//! Desktop sign-in and Pro renewal.
//!
//! Sign-in opens convt.app/device in the browser. The account supplies the
//! online Pro trial and renews paid Pro keys. Sign-in opens convt.app/device in the
//! browser with a fresh [`Pending`] flow; the site answers with a
//! `convt://auth` link, which counts only while that flow is pending (see
//! `convt_license::account`). The device token goes to the credential store
//! next to the license key.
//!
//! While signed in, the app asks convt.app for the account's current Pro key
//! at most once a UTC day (checked at launch and every few hours while it
//! runs), and when the user clicks Refresh license. A key
//! that comes back is stored without asking, but only when it covers newer
//! builds than the stored one ([`Licensing::offer_key`]). Offline, or when
//! the subscription lapsed, the stored key stays. Online-only Pro instead
//! requires a fresh account response every few minutes and never stores a key.
//!
//! [`Licensing::offer_key`]: convt_license::client::Licensing::offer_key

use std::sync::Arc;
use std::time::{Duration, Instant};

use convt_license::account::{
    Access as RemoteAccess, Api, ApiError, LicenseReply, Pending, Session,
};
use convt_license::client::{ActivateError, OnlineProLease, Renewed, today};
use convt_license::date;
use gpui_kit::{Context, Task};

use crate::model::AppState;
use crate::request::AuthReply;
use crate::settings::TrialCache;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
const ONLINE_PRO_REFRESH: Duration = Duration::from_secs(3 * 60);

/// How long to wait before asking again while the trial checkout is open.
/// Most checkouts finish within a minute, so the first minute asks every 2 s
/// and "Your free trial is on" follows the payment page closely; then every
/// 10 s to two minutes and every 60 s after that, 120 s after a 429. That is
/// about 50 requests over the 15 minutes, under convt.app's 90 an hour per
/// device (`deviceLimits.renewPerDevice`).
fn trial_poll_delay(elapsed_secs: u64, rate_limited: bool) -> std::time::Duration {
    if rate_limited {
        std::time::Duration::from_secs(120)
    } else if elapsed_secs < 60 {
        std::time::Duration::from_secs(2)
    } else if elapsed_secs < 120 {
        std::time::Duration::from_secs(10)
    } else {
        std::time::Duration::from_secs(60)
    }
}

/// An address as the app shows it: the first letter, `***`, then the domain
/// (`a***@example.com`), as convt.app's `maskEmail` writes it. The full
/// address never appears on screen, so a screenshot or screen share doesn't
/// give it away. Anything without an `@` shows as `***`.
pub fn masked_email(email: &str) -> String {
    match email.split_once('@') {
        Some((local, domain)) => {
            let first: String = local.chars().take(1).collect();
            format!("{first}***@{domain}")
        }
        None => "***".to_string(),
    }
}

#[cfg(test)]
mod mask_tests {
    use super::masked_email;

    fn address(local: &str, domain: &str) -> String {
        [local, domain].join("@")
    }

    #[test]
    fn addresses_keep_the_first_letter_and_the_domain() {
        assert_eq!(
            masked_email(&address("someone.long", "example.com")),
            "s***@example.com"
        );
        assert_eq!(
            masked_email(&address("a", "example.com")),
            "a***@example.com"
        );
        assert_eq!(masked_email(&address("", "example.com")), "***@example.com");
        // Not split inside a character.
        assert_eq!(
            masked_email(&address("élodie", "example.fr")),
            "é***@example.fr"
        );
    }

    #[test]
    fn anything_else_hides_entirely() {
        assert_eq!(masked_email("pro-tester"), "***");
        assert_eq!(masked_email(""), "***");
    }
}

#[cfg(test)]
mod poll_tests {
    use super::trial_poll_delay;
    use std::time::Duration;

    #[test]
    fn trial_poll_schedule_stays_below_hourly_limit() {
        assert_eq!(trial_poll_delay(0, false), Duration::from_secs(2));
        assert_eq!(trial_poll_delay(59, false), Duration::from_secs(2));
        assert_eq!(trial_poll_delay(60, false), Duration::from_secs(10));
        assert_eq!(trial_poll_delay(119, false), Duration::from_secs(10));
        assert_eq!(trial_poll_delay(120, false), Duration::from_secs(60));
        assert_eq!(trial_poll_delay(900, false), Duration::from_secs(60));
        assert_eq!(trial_poll_delay(0, true), Duration::from_secs(120));
        assert_eq!(trial_poll_delay(120, true), Duration::from_secs(120));
        // The whole 15 minutes, without 429s, stays under the server's 90 an hour.
        let (mut elapsed, mut calls) = (0, 1);
        while elapsed < 15 * 60 {
            elapsed += trial_poll_delay(elapsed, false).as_secs();
            calls += 1;
        }
        assert!(calls < 60, "{calls} calls");
    }
}

/// Where a sign-in stands. Whether the app is signed in is
/// [`Account::session`]; this is the flow on top of it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SignIn {
    Idle,
    /// The browser is open on convt.app/device.
    Waiting,
    /// The link came back; the app is trading the code for a token.
    Finishing,
    Failed(String),
}

/// A way of signing in the app can start directly. convt.app/device goes
/// straight to it instead of showing its chooser. Every other way, email
/// included, is on the chooser itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Provider {
    Google,
}

/// What the signed-in account allows on this computer, as of the last
/// license refresh. `None` on [`Account::access`] until one has answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Access {
    /// Pro cloud access. Local conversion requires a key or a current online lease.
    Pro,
    /// A Pro trial through Polar. Conversions work through this UTC day
    /// (`YYYY-MM-DD`). No key is signed for a trial.
    Trial { ends_on: String },
    /// No subscription, and the account can still start its one trial:
    /// [`AppState::start_trial`] opens this checkout.
    CanStartTrial { checkout_url: String },
    /// No Pro and no trial left: buying is the way on.
    Lapsed,
}

/// Where the last license refresh stands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refresh {
    Idle,
    Running,
    Done(String),
    Failed(String),
}

pub struct Account {
    /// convt.app, or the dev server a build from source points at.
    url: String,
    api: Arc<dyn Api>,
    pending: Option<Pending>,
    /// The page the browser was sent to, for "Open the page again".
    page: Option<String>,
    pub session: Option<Session>,
    pub sign_in: SignIn,
    pub refresh: Refresh,
    /// Something to tell the user that isn't the state of a flow, such as a
    /// sign-in link the app ignored.
    pub notice: Option<String>,
    /// What the account allows, from the last refresh.
    pub access: Option<Access>,
    /// The trial checkout is open in the browser; refreshes repeat until it
    /// comes back as a trial or Pro.
    pub awaiting_trial: bool,
    trial_poll_started: Option<Instant>,
    /// When the trial poll last asked, so a focus check doesn't pile on.
    trial_checked_at: Option<Instant>,
    identity_attempted: bool,
    _sign_in_task: Option<Task<()>>,
    _refresh_task: Option<Task<()>>,
    online_check: Option<Task<()>>,
}

impl Account {
    pub fn new(url: String, api: Arc<dyn Api>, session: Option<Session>) -> Self {
        Self {
            url,
            api,
            pending: None,
            page: None,
            session,
            sign_in: SignIn::Idle,
            refresh: Refresh::Idle,
            notice: None,
            access: None,
            awaiting_trial: false,
            trial_poll_started: None,
            trial_checked_at: None,
            identity_attempted: false,
            _sign_in_task: None,
            _refresh_task: None,
            online_check: None,
        }
    }

    pub fn email(&self) -> Option<&str> {
        self.session.as_ref().map(|s| s.email.as_str())
    }

    /// The signed-in address as the windows show it ([`masked_email`]).
    pub fn masked_email(&self) -> Option<String> {
        self.email().map(masked_email)
    }

    /// Whether the signed-in account can start its Pro trial now, so the
    /// windows offer Start free trial after onboarding too.
    pub fn can_start_trial(&self) -> bool {
        self.session.is_some() && matches!(self.access, Some(Access::CanStartTrial { .. }))
    }

    pub fn checking_online_pro(&self) -> bool {
        self.online_check.is_some()
    }

    /// The site this build signs in to.
    pub(crate) fn url(&self) -> &str {
        &self.url
    }

    /// The client for convt.app, which cloud jobs ask for credentials.
    pub(crate) fn api(&self) -> Arc<dyn Api> {
        self.api.clone()
    }
}

/// Runs `work` on its own thread, then `done` on the app state with its
/// result. Network calls never run on the UI thread.
pub(crate) fn background<T: Send + 'static>(
    cx: &mut Context<AppState>,
    work: impl FnOnce() -> T + Send + 'static,
    done: impl FnOnce(&mut AppState, T, &mut Context<AppState>) + 'static,
) -> Task<()> {
    let (tx, rx) = futures::channel::oneshot::channel();
    std::thread::Builder::new()
        .name("convt-account".into())
        .spawn(move || drop(tx.send(work())))
        .expect("spawn the account thread");
    cx.spawn(async move |this, cx| {
        if let Ok(value) = rx.await {
            let _ = this.update(cx, |state, cx| done(state, value, cx));
        }
    })
}

/// This computer's name, as the dashboard lists it.
fn device_name() -> String {
    #[cfg(unix)]
    {
        let mut buf = [0u8; 256];
        // SAFETY: the buffer is valid for its length, and gethostname writes
        // at most that many bytes.
        let ok = unsafe { libc::gethostname(buf.as_mut_ptr().cast(), buf.len()) } == 0;
        let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
        let name = String::from_utf8_lossy(&buf[..end]);
        let name = name.trim().trim_end_matches(".local");
        if ok && !name.is_empty() {
            return name.to_string();
        }
    }
    #[cfg(windows)]
    if let Ok(name) = std::env::var("COMPUTERNAME")
        && !name.trim().is_empty()
    {
        return name.trim().to_string();
    }
    "This computer".into()
}

pub(crate) fn os_name() -> &'static str {
    match std::env::consts::OS {
        "macos" => "macOS",
        "windows" => "Windows",
        "linux" => "Linux",
        other => other,
    }
}

impl AppState {
    /// Opens convt.app/device in the browser with a new sign-in flow. A flow
    /// already waiting is replaced, so only the newest page's link counts.
    pub fn start_sign_in(&mut self, cx: &mut Context<Self>) {
        self.start_sign_in_page(None, cx);
    }

    fn start_sign_in_page(&mut self, provider: Option<Provider>, cx: &mut Context<Self>) {
        let account = &mut self.account;
        // A link already came back and its code is being traded; a second
        // flow now would race the first one's result.
        if account.sign_in == SignIn::Finishing {
            return;
        }
        account.notice = None;
        let pending = match Pending::new() {
            Ok(pending) => pending,
            Err(e) => {
                account.sign_in = SignIn::Failed(format!("Sign-in couldn't start: {e}"));
                cx.notify();
                return;
            }
        };
        let mut page = pending.url(&account.url, &device_name(), os_name(), VERSION);
        if let Some(provider) = provider {
            page.push_str("&provider=");
            page.push_str(match provider {
                Provider::Google => "google",
            });
        }
        account.pending = Some(pending);
        account.page = Some(page.clone());
        account.sign_in = SignIn::Waiting;
        cx.open_url(&page);
        cx.notify();
    }

    /// [`Self::start_sign_in`], with the page told which button was pressed.
    pub fn start_sign_in_with(&mut self, provider: Provider, cx: &mut Context<Self>) {
        self.start_sign_in_page(Some(provider), cx);
    }

    /// Opens the account's trial checkout and keeps refreshing until the
    /// trial shows up. Does nothing unless [`Access::CanStartTrial`].
    pub fn start_trial(&mut self, cx: &mut Context<Self>) {
        if let Some(Access::CanStartTrial { checkout_url }) = &self.account.access {
            cx.open_url(checkout_url);
            self.account.awaiting_trial = true;
            self.account.trial_poll_started = Some(Instant::now());
            self.refresh_license(cx);
            cx.notify();
        }
    }

    /// A window came to the front while the trial checkout is open: the buyer
    /// is likely back from the browser, so ask now rather than at the next
    /// poll. At most once every 2 s, and never on top of a running request.
    pub fn check_trial_on_focus(&mut self, cx: &mut Context<Self>) {
        if !self.account.awaiting_trial
            || self.account.session.is_none()
            || self.account.refresh == Refresh::Running
            || !matches!(self.account.access, Some(Access::CanStartTrial { .. }))
            || self
                .account
                .trial_checked_at
                .is_some_and(|t| t.elapsed() < std::time::Duration::from_secs(2))
        {
            return;
        }
        self.refresh_license(cx);
    }

    /// Opens the waiting flow's page again, for a browser tab that was closed.
    pub fn reopen_sign_in(&mut self, cx: &mut Context<Self>) {
        if let (SignIn::Waiting, Some(page)) = (&self.account.sign_in, &self.account.page) {
            cx.open_url(page);
        }
    }

    /// Makes the trial poll's last ask look `by` older, for the focus check.
    #[cfg(test)]
    pub fn age_trial_check(&mut self, by: std::time::Duration) {
        self.account.trial_checked_at = self.account.trial_checked_at.map(|t| t - by);
    }

    /// Makes the waiting sign-in look `by` older, for tests of the timeout.
    #[cfg(test)]
    pub fn age_sign_in(&mut self, by: std::time::Duration) {
        self.account.pending = self.account.pending.take().map(|p| p.started_earlier(by));
    }

    pub fn cancel_sign_in(&mut self, cx: &mut Context<Self>) {
        if self.account.sign_in == SignIn::Waiting {
            self.account.pending = None;
            self.account.page = None;
            self.account.sign_in = SignIn::Idle;
            cx.notify();
        }
    }

    /// Handles a `convt://auth` link. It counts only while this app waits
    /// for the browser with a flow whose state matches; the flow is used up
    /// either way, so the same link can't sign in twice. Anything else is
    /// dropped without a network call, and the user is told why.
    pub fn finish_sign_in(
        &mut self,
        reply: AuthReply,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let now = Instant::now();
        let account = &mut self.account;
        let waiting = account.sign_in == SignIn::Waiting;
        let pending = account
            .pending
            .take_if(|p| waiting && (p.accepts(&reply.state, now) || p.expired(now)));
        let Some(pending) = pending else {
            let message = "Ignored a sign-in link that convt didn't start.";
            tracing::warn!("ignored a convt://auth link with no matching sign-in");
            account.notice = Some(message.into());
            cx.notify();
            return Err(message.into());
        };
        account.page = None;
        account.notice = None;
        if pending.expired(now) {
            account.sign_in =
                SignIn::Failed("The sign-in took too long. Start it again from convt.".into());
            cx.notify();
            return Err("expired".into());
        }
        let code = match reply.code {
            Ok(code) => code,
            Err(_) => {
                account.sign_in = SignIn::Failed("Sign-in was cancelled in the browser.".into());
                cx.notify();
                return Err("cancelled".into());
            }
        };
        account.sign_in = SignIn::Finishing;
        let api = account.api.clone();
        let verifier = pending.verifier().to_string();
        account._sign_in_task = Some(background(
            cx,
            move || api.exchange(&code, &verifier),
            |state, result, cx| state.signed_in(result, cx),
        ));
        cx.notify();
        Ok(())
    }

    fn signed_in(&mut self, result: Result<Session, ApiError>, cx: &mut Context<Self>) {
        match result.map_err(|e| e.to_string()).and_then(|session| {
            self.licensing
                .save_session(&session)
                .map(|()| session)
                .map_err(|e| format!("Signed in, but the sign-in couldn't be saved: {e}"))
        }) {
            Ok(session) => {
                if self.account.checking_online_pro()
                    || self
                        .account
                        .session
                        .as_ref()
                        .is_some_and(|old| old.user_id.is_none() || old.user_id != session.user_id)
                {
                    self.clear_account_access(cx);
                }
                self.account.session = Some(session);
                self.account.identity_attempted = false;
                self.sync_telemetry_identity(cx);
                self.account.sign_in = SignIn::Idle;
                // Signing in was the user's action; fetch the Pro key now.
                self.refresh_license(cx);
            }
            Err(e) => self.account.sign_in = SignIn::Failed(e),
        }
        cx.notify();
    }

    fn clear_account_access(&mut self, cx: &mut Context<Self>) {
        self.account.access = None;
        self.account.refresh = Refresh::Idle;
        self.account._refresh_task = None;
        self.account.online_check = None;
        self.licensing.set_online_pro(None);
        self.account.awaiting_trial = false;
        self.account.trial_poll_started = None;
        self.update_settings(|s| s.trial_cache = None, cx);
        self.licensing.set_account_trial(None);
        self.license = self.licensing.state();
    }

    /// Forgets a sign-in convt.app says was revoked, as from the dashboard:
    /// the token, the account's access and its trial. A refresh still
    /// running for it is dropped, so its answer can't bring them back or
    /// hold up the next sign-in's refresh.
    pub(crate) fn forget_revoked_session(&mut self, cx: &mut Context<Self>) {
        if let Err(e) = self.licensing.clear_session() {
            tracing::warn!(error = %e, "could not forget a revoked sign-in");
        }
        self.account.session = None;
        self.account.identity_attempted = false;
        self.sync_telemetry_identity(cx);
        self.clear_account_access(cx);
    }

    /// Signs this computer out: forgets the token here and revokes it on
    /// convt.app. The license key stays.
    pub fn sign_out(&mut self, cx: &mut Context<Self>) {
        let Some(session) = self.account.session.take() else {
            return;
        };
        if let Err(e) = self.licensing.clear_session() {
            self.account.notice = Some(format!("The sign-in couldn't be removed: {e}"));
            self.account.session = Some(session);
            cx.notify();
            return;
        }
        self.account.sign_in = SignIn::Idle;
        self.account.identity_attempted = false;
        self.account.notice = Some("Signed out. The license on this computer stays.".into());
        self.sync_telemetry_identity(cx);
        self.clear_account_access(cx);
        // Best effort: the dashboard can sign this computer out too.
        let api = self.account.api.clone();
        self.account._sign_in_task = Some(background(
            cx,
            move || api.sign_out(&session.token),
            |_, result, _| {
                if let Err(e) = result {
                    tracing::info!(error = %e, "convt.app didn't confirm the sign-out");
                }
            },
        ));
        cx.notify();
    }

    /// The day's renewal: asks for the current Pro key if signed in and not
    /// yet asked today (UTC). Runs at launch and then periodically
    /// (`AppState::start_update_checks`). A signed-in computer that can't
    /// convert also asks once per run when it doesn't know what the account
    /// offers, so a trial skipped earlier today is offered again.
    pub fn renew_if_due(&mut self, cx: &mut Context<Self>) {
        let today = date::from_days(today());
        // A Desktop key converts on its own, but whether Cloud is on comes from
        // the account (a Desktop + Cloud year), so ask once per run for that too.
        let desktop_key = matches!(&self.license, convt_license::client::State::Licensed(l) if l.plan == convt_license::Plan::Desktop);
        let unknown_offer = self.account.access.is_none()
            && self.account.refresh == Refresh::Idle
            && (!self.license.allows_conversion() || desktop_key);
        if self.account.session.is_some()
            && (unknown_offer
                || (!self.account.identity_attempted
                    && self
                        .account
                        .session
                        .as_ref()
                        .is_some_and(|s| s.user_id.is_none()))
                || self.settings.license_checked.as_deref() != Some(today.as_str()))
        {
            self.refresh_license(cx);
        }
    }

    /// Asks convt.app for the current Pro key. Does nothing while signed
    /// out or while a refresh runs.
    pub fn refresh_license(&mut self, cx: &mut Context<Self>) {
        let Some(token) = self.account.session.as_ref().map(|s| s.token.clone()) else {
            return;
        };
        if self.account.refresh == Refresh::Running {
            return;
        }
        let today = date::from_days(today());
        self.account.identity_attempted = true;
        if !self.account.checking_online_pro()
            || self.settings.license_checked.as_deref() != Some(today.as_str())
        {
            self.update_settings(|s| s.license_checked = Some(today), cx);
        }
        self.account.notice = None;
        self.account.refresh = Refresh::Running;
        if self.account.awaiting_trial {
            self.account.trial_checked_at = Some(Instant::now());
        }
        let api = self.account.api.clone();
        let lease = OnlineProLease::start();
        self.account._refresh_task = Some(background(
            cx,
            move || api.current_key(&token, VERSION),
            move |state, result, cx| state.renewed(result, lease, cx),
        ));
        cx.notify();
    }

    fn schedule_online_check(&mut self, cx: &mut Context<Self>) {
        self.account.online_check = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(ONLINE_PRO_REFRESH).await;
            if this.update(cx, |s, cx| s.refresh_license(cx)).is_err() {
                return;
            }
            cx.background_executor()
                .timer(OnlineProLease::LIFETIME - ONLINE_PRO_REFRESH)
                .await;
            let _ = this.update(cx, |s, cx| {
                s.licensing.set_online_pro(None);
                s.account.access = None;
                s.license = s.licensing.state();
                cx.notify();
            });
        }));
    }

    fn renewed(
        &mut self,
        result: Result<LicenseReply, ApiError>,
        lease: OnlineProLease,
        cx: &mut Context<Self>,
    ) {
        self.observe_trial(cx);
        let kept = "The license on this computer stays as it is.";
        let rate_limited = matches!(&result, Err(ApiError::RateLimited));
        let was_online = self.account.online_check.take().is_some();
        if was_online {
            self.licensing.set_online_pro(None);
            self.account.access = None;
        }
        self.account.refresh = match result {
            Ok(reply) => {
                if let Some(user_id) = &reply.user_id
                    && let Some(session) = &mut self.account.session
                    && (!was_online || session.user_id.as_ref() != Some(user_id))
                {
                    session.user_id = Some(user_id.clone());
                    let _ = self.licensing.save_session(session);
                }
                self.sync_telemetry_identity(cx);
                let remote_access = reply.access;
                self.account.access = remote_access.clone().map(|access| match access {
                    RemoteAccess::Pro { .. } => Access::Pro,
                    RemoteAccess::Trial { ends_on, .. } => Access::Trial { ends_on },
                    RemoteAccess::CanStartTrial { checkout_url } => {
                        Access::CanStartTrial { checkout_url }
                    }
                    RemoteAccess::Lapsed => Access::Lapsed,
                });
                match &self.account.access {
                    Some(Access::Trial { ends_on }) => {
                        let ends_on = ends_on.clone();
                        let ends_at = match &remote_access {
                            Some(RemoteAccess::Trial { ends_at, .. }) => ends_at.clone(),
                            _ => None,
                        };
                        self.update_settings(
                            |s| {
                                s.trial_cache = ends_at.clone().map(|ends_at| TrialCache {
                                    ends_at,
                                    fetched_on: date::from_days(today()),
                                })
                            },
                            cx,
                        );
                        self.licensing
                            .set_account_trial_exact(Some(ends_on), ends_at);
                    }
                    Some(Access::Pro | Access::CanStartTrial { .. } | Access::Lapsed) | None => {
                        if !was_online || self.settings.trial_cache.is_some() {
                            self.update_settings(|s| s.trial_cache = None, cx);
                        }
                        self.licensing.set_account_trial(None);
                    }
                }
                if self
                    .account
                    .access
                    .as_ref()
                    .is_some_and(|a| matches!(a, Access::Trial { .. } | Access::Pro))
                {
                    self.account.awaiting_trial = false;
                    self.account.trial_poll_started = None;
                }
                if matches!(remote_access, Some(RemoteAccess::Pro { online_only: true })) {
                    self.schedule_online_check(cx);
                    self.account.refresh = if lease.active() {
                        self.licensing.set_online_pro(Some(lease));
                        Refresh::Done("Pro is active while you're online.".into())
                    } else {
                        self.account.access = None;
                        Refresh::Failed("Pro access expired. Refresh your license.".into())
                    };
                    return self.after_refresh(cx, rate_limited);
                }
                // The account's Desktop key first: a Desktop or Desktop + Cloud buyer
                // who only signed in gets a working license without pasting a key.
                let desktop = reply
                    .desktop_key
                    .as_deref()
                    .map(|key| self.licensing.offer_desktop_key(key));
                match (desktop, reply.key) {
                    (Some(Err(ActivateError::Store(e))), _) => {
                        Refresh::Failed(format!("The license couldn't be saved: {e}"))
                    }
                    (Some(Ok(Renewed::Stored(l))), _) => {
                        self.telemetry.capture(
                            crate::telemetry::Event::Activated(l.plan),
                            &self.licensing.state(),
                        );
                        Refresh::Done(
                            "Got your Desktop license. It covers every version of convt.".into(),
                        )
                    }
                    (_, Some(key)) => match self.licensing.offer_key(&key) {
                        Ok(Renewed::Stored(l)) => {
                            self.telemetry.capture(
                                crate::telemetry::Event::Activated(l.plan),
                                &self.licensing.state(),
                            );
                            Refresh::Done(format!(
                                "Got your Pro key, with updates until {}.",
                                l.updates_until
                            ))
                        }
                        Ok(Renewed::Kept(l)) => Refresh::Done(format!(
                            "Your license is up to date, with updates until {}.",
                            l.updates_until
                        )),
                        Err(ActivateError::Store(e)) => {
                            Refresh::Failed(format!("The new key couldn't be saved: {e}"))
                        }
                        Err(_) => Refresh::Failed(format!(
                            "convt.app sent a key this build doesn't accept. {kept}"
                        )),
                    },
                    (Some(Ok(Renewed::Kept(l))), None)
                        if l.plan == convt_license::Plan::Desktop =>
                    {
                        Refresh::Done("Your Desktop license is on this computer.".into())
                    }
                    (_, None) => {
                        Refresh::Done(format!("This account has no Pro key on convt.app. {kept}"))
                    }
                }
            }
            Err(ApiError::SignedOut) => {
                self.forget_revoked_session(cx);
                Refresh::Failed(format!(
                    "This computer was signed out of convt.app. Sign in again to keep Pro renewing. {kept}"
                ))
            }
            Err(e) if was_online => {
                self.schedule_online_check(cx);
                Refresh::Failed(format!("Couldn't verify online Pro access. {e}"))
            }
            Err(e) => Refresh::Failed(format!("Couldn't refresh the license. {e} {kept}")),
        };
        self.after_refresh(cx, rate_limited);
    }

    fn after_refresh(&mut self, cx: &mut Context<Self>, rate_limited: bool) {
        if self.account.awaiting_trial
            && self
                .account
                .trial_poll_started
                .is_some_and(|t| t.elapsed() < std::time::Duration::from_secs(15 * 60))
            && matches!(self.account.access, Some(Access::CanStartTrial { .. }))
        {
            if self.account.session.is_some() {
                let elapsed = self
                    .account
                    .trial_poll_started
                    .map_or(0, |t| t.elapsed().as_secs());
                let delay = trial_poll_delay(elapsed, rate_limited);
                self.account._refresh_task = Some(cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(delay).await;
                    let _ = this.update(cx, |state, cx| {
                        if state.account.awaiting_trial && state.account.refresh != Refresh::Running
                        {
                            state.refresh_license(cx);
                        }
                    });
                }));
            }
        } else if self
            .account
            .trial_poll_started
            .is_some_and(|t| t.elapsed() >= std::time::Duration::from_secs(15 * 60))
        {
            self.account.awaiting_trial = false;
            self.account.trial_poll_started = None;
        }
        self.license = self.licensing.state();
        // A renewed key may cover an update that needed renewing.
        self.observe_trial(cx);
        self.reselect_update(cx);
        cx.notify();
    }
}
