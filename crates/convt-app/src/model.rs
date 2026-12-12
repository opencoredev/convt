//! The app's shared state: the job runner and queue, history, settings and
//! presets. Every window reads one [`AppState`] entity and changes it through
//! the methods here.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use convt_core::{
    Format, Job, MenuChoices, Options, Output, Preset, Registry, expand_inputs,
    format_by_extension, format_by_id,
};
use convt_license::License;
use convt_license::account::{self, Api};
use convt_license::client::{self, Licensing};
use convt_license::date;
use futures::StreamExt;
use futures::channel::mpsc::unbounded;
use gpui_kit::{App, Context, Entity, Global, SharedString, SystemNotification, Task};

use crate::account::Account;
use crate::cloud::{self, CloudAccess};
use crate::feedback;
use crate::history::{History, Outcome, Record, Setup};
use crate::jobs::{Entry, JobId, Queue, Runner, Status};
use crate::pack::{self, Failure};
use crate::request::Request;
use crate::settings::{Kind, Settings, write_atomic};
use crate::telemetry::Consent;
use crate::update::{Update, UpdateConfig};

/// How many rows the History tab shows.
const RECENT: usize = 200;

/// Where the app keeps its files. Tests point these at a temp directory.
pub struct Paths {
    #[cfg(test)]
    pub telemetry: Option<crate::telemetry::Telemetry>,
    /// `None` keeps settings in memory only.
    pub settings: Option<PathBuf>,
    /// `None` keeps history in memory only.
    pub history: Option<PathBuf>,
    pub presets: Option<PathBuf>,
    /// The right-click menu lists. `None` keeps them in memory only.
    pub menu: Option<PathBuf>,
    /// The trial file, the key store and whether this build checks licenses.
    pub license: client::Config,
    /// The site desktop sign-in and renewal talk to, and how. Tests script
    /// their own [`Api`] so they never reach the network.
    pub account_url: String,
    pub account_api: Arc<dyn Api>,
    /// Where the Feedback window sends to. Tests script their own.
    pub feedback: Arc<dyn feedback::Sender>,
    /// The update check's key, transport and install target. Tests script
    /// their own transport.
    pub update: UpdateConfig,
}

impl Paths {
    pub fn from_env() -> Self {
        use convt_engines::paths;
        Self {
            #[cfg(test)]
            telemetry: None,
            settings: Settings::path(),
            history: History::path(),
            presets: paths::presets_dir(),
            menu: paths::menu_file(),
            license: client::Config::from_env(paths::config_dir(), paths::data_dir()),
            account_url: account::account_url(),
            account_api: Arc::new(account::Http::new(&account::account_url())),
            feedback: Arc::new(feedback::Http::new(&account::account_url())),
            update: UpdateConfig::from_env(),
        }
    }
}

/// Finished jobs since the queue was last idle, for the summary notification.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Batch {
    pub done: usize,
    pub failed: usize,
    pub cancelled: usize,
    /// Finished jobs whose result the progress HUD didn't show. With none,
    /// the HUD said it all and no notification repeats it.
    pub outside_hud: usize,
}

impl Batch {
    /// The notification for a finished batch, or `None` if the user
    /// cancelled everything.
    pub fn summary(&self) -> Option<(String, String)> {
        let files = |n: usize| {
            if n == 1 {
                "1 file".to_string()
            } else {
                format!("{n} files")
            }
        };
        match (self.done, self.failed) {
            (0, 0) => None,
            (done, 0) => Some((
                "Conversion finished".into(),
                format!("Converted {}.", files(done)),
            )),
            (0, failed) => Some((
                "Conversion failed".into(),
                format!("{} could not be converted.", files(failed)),
            )),
            (done, failed) => Some((
                "Conversion finished with errors".into(),
                format!("Converted {}; {} failed.", files(done), files(failed)),
            )),
        }
    }
}

/// The formats every file in a selection can become, in the first file's
/// order, plus the files that can't be converted at all.
#[derive(Debug, Default, PartialEq)]
pub struct Targets {
    pub formats: Vec<&'static Format>,
    pub unsupported: Vec<PathBuf>,
    /// The formats in `formats` that some file reaches only with the
    /// document pack. Empty unless [`targets_with_pack`] made the list.
    pub pack: Vec<&'static Format>,
}

pub fn common_targets(registry: &Registry, files: &[PathBuf]) -> Targets {
    let mut out = Targets::default();
    let mut first = true;
    for file in files {
        let targets = format_by_extension(file)
            .map(|f| registry.targets(f))
            .unwrap_or_default();
        if targets.is_empty() {
            out.unsupported.push(file.clone());
        } else if first {
            out.formats = targets;
            first = false;
        } else {
            out.formats.retain(|f| targets.contains(f));
        }
    }
    out
}

/// [`common_targets`] plus the formats every file could become with the
/// document pack, from `planned` (`None` when this build has no pack to
/// download). `unsupported` still lists the files that can't convert now.
pub fn targets_with_pack(
    registry: &Registry,
    planned: Option<&Registry>,
    files: &[PathBuf],
) -> Targets {
    let mut out = common_targets(registry, files);
    let Some(planned) = planned else {
        return out;
    };
    let with_pack = common_targets(planned, files);
    let now: Vec<Vec<&'static Format>> = files
        .iter()
        .map(|file| {
            format_by_extension(file)
                .map(|f| registry.targets(f))
                .unwrap_or_default()
        })
        .collect();
    for to in with_pack.formats {
        let reached = |targets: &Vec<&'static Format>| targets.contains(&to);
        // Files the pack can't help either are skipped, as without it.
        let needs_pack = files
            .iter()
            .zip(&now)
            .any(|(file, now)| !reached(now) && !with_pack.unsupported.contains(file));
        if needs_pack {
            out.pack.push(to);
        }
        if !out.formats.contains(&to) {
            out.formats.push(to);
        }
    }
    // The registry's order: by kind, then name.
    out.formats.sort_by_key(|f| (f.category as u8, f.name));
    out
}

/// What [`AppState::add_files`] did.
#[derive(Debug, Default)]
pub struct Added {
    pub jobs: Vec<JobId>,
    /// Files with no default format they can reach.
    pub ask: Vec<PathBuf>,
    /// The default every file in `ask` shares and could reach with the
    /// document pack, so Quick convert opens with it picked.
    pub ask_to: Option<&'static Format>,
    /// Folders that could not be read, or why the license stopped the batch.
    pub errors: Vec<String>,
}

/// Files to convert, plus a message for each folder that could not be read.
#[derive(Debug, Default)]
pub struct Expanded {
    pub files: Vec<PathBuf>,
    pub unreadable: Vec<String>,
}

/// Expands folders to the files directly inside them. Folder files that no
/// engine reads are skipped; explicit files are kept so the user hears why.
/// A folder that can't be read is reported without losing the others.
pub fn expand(registry: &Registry, paths: &[PathBuf]) -> Expanded {
    expand_with(registry, paths, false)
}

/// [`expand`] that also keeps documents in folders that no engine reads
/// yet, so a window can offer the document pack instead of dropping them.
pub fn expand_keeping_documents(registry: &Registry, paths: &[PathBuf]) -> Expanded {
    expand_with(registry, paths, true)
}

fn expand_with(registry: &Registry, paths: &[PathBuf], documents: bool) -> Expanded {
    let mut out = Expanded::default();
    for path in paths {
        let items = match expand_inputs(std::slice::from_ref(path), false) {
            Ok(items) => items,
            Err(e) => {
                out.unreadable
                    .push(format!("Could not read {}: {e}", path.display()));
                continue;
            }
        };
        out.files.extend(
            items
                .into_iter()
                .filter(|item| {
                    item.explicit
                        || format_by_extension(&item.input).is_some_and(|f| {
                            !registry.targets(f).is_empty() || (documents && pack::is_document(f))
                        })
                })
                .map(|item| item.input),
        );
    }
    out
}

pub fn valid_preset_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-'))
        && !name.starts_with([' ', '-'])
        && !name.ends_with(' ')
}

/// Where the document pack stands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PackPhase {
    Idle,
    Working(pack::Progress),
    /// Installed this session.
    Done,
    Failed(Failure),
}

/// The document pack as the windows show it.
#[derive(Debug, Clone)]
pub struct PackState {
    pub status: pack::Status,
    pub offer: pack::Offer,
    pub phase: PackPhase,
    pub removing: bool,
    /// Why the last download or removal couldn't start, or why a removal
    /// failed.
    pub notice: Option<String>,
}

enum PackEvent {
    Progress(pack::Progress),
    Installed(Result<PathBuf, Failure>),
    Removed(Result<(), String>),
}

/// What the registries say about documents and the pack, worked out when
/// they change rather than on every frame.
#[derive(Default)]
struct DocumentSummary {
    supported: bool,
    worth_offering: bool,
    adds: String,
}

pub struct AppState {
    pub registry: Arc<Registry>,
    /// [`Self::registry`] as it would be with the document pack, rebuilt
    /// with it. Only for showing what the pack adds; never run a job with it.
    pub planned: Arc<Registry>,
    /// Counts registry rebuilds, so windows know to recompute targets.
    pub registry_generation: u64,
    /// What the registries say about documents, kept with them because
    /// working it out sweeps every format's targets.
    documents: DocumentSummary,
    packs: Arc<dyn pack::Backend>,
    pub pack: PackState,
    pack_cancel: Option<Arc<AtomicBool>>,
    _pack_task: Option<Task<()>>,
    /// How many more times a network or server failure of this download
    /// retries by itself (see [`PACK_RETRY_DELAYS`]).
    pack_retries: usize,
    /// The wait before the next retry, while there is one.
    pack_retry: Option<Task<()>>,
    runner: Runner,
    pub queue: Queue,
    history: History,
    /// The newest history rows, refreshed whenever history changes.
    pub recent: Vec<Record>,
    /// The history record id written for each finished job in this session, so
    /// Details can open the exact failed attempt even for repeated runs.
    recorded: HashMap<JobId, i64>,
    pub settings: Settings,
    pub(crate) telemetry: crate::telemetry::Telemetry,
    telemetry_opened: bool,
    telemetry_persisted: bool,
    /// Set when turning telemetry off couldn't be written to `settings.toml`,
    /// so the UI can warn the user and offer a retry while keeping sending off
    /// for this session.
    pub telemetry_save_error: Option<String>,
    settings_path: Option<PathBuf>,
    /// Last bytes we loaded from or wrote to `settings.toml`, so external
    /// edits (e.g. via Edit TOML) are detected even within coarse mtime ticks.
    settings_snapshot: Option<Vec<u8>>,
    pub presets: BTreeMap<String, Result<Preset, String>>,
    pub presets_dir: Option<PathBuf>,
    /// The formats right-click menus offer, by kind of file. The CLI reads
    /// the same file, so Explorer and the Linux menus follow it too.
    pub menu: MenuChoices,
    menu_path: Option<PathBuf>,
    /// Counts menu changes, so the Finder target list is published again.
    pub menu_generation: u64,
    /// Why the menu choices couldn't be read or saved, shown in the Menu tab.
    pub menu_error: Option<String>,
    /// Problems loading or saving app files, shown in the Settings tab.
    pub errors: Vec<String>,
    pub(crate) licensing: Licensing,
    /// Where this machine stands, refreshed whenever it can change.
    pub license: client::State,
    /// Desktop sign-in and Pro renewal.
    pub account: Account,
    /// Sends what the Feedback window collects.
    pub feedback: Arc<dyn feedback::Sender>,
    pub(crate) update_config: UpdateConfig,
    /// What the last update check found.
    pub update: Update,
    pub(crate) _update_task: Option<Task<()>>,
    /// When (Unix seconds) the last update check started, this session.
    pub(crate) update_attempted: Option<u64>,
    /// Wakes every [`crate::update::SCHEDULE_TICK`] to run checks that are due.
    pub(crate) _update_schedule: Option<Task<()>>,
    /// The last manifest accepted this session, to select again when the
    /// license changes.
    pub(crate) update_manifest: Option<Arc<Vec<u8>>>,
    /// The update download and install, when this install updates itself.
    pub(crate) updater: crate::update::Updater,
    /// The cloud jobs API client. Building it sends nothing; only a cloud
    /// conversion does.
    cloud_api: Arc<dyn cloud::CloudApi>,
    /// How often a cloud job asks how it is doing.
    cloud_poll: std::time::Duration,
    batch: Batch,
    /// Jobs from silent conversions (a target picked in a background menu).
    /// Explorer requests that ask to show progress are tracked like normal
    /// batches so the Activity window gets a summary and reveal behavior.
    silent: HashSet<JobId>,
    /// What [`Self::apply`] would have revealed, in tests.
    #[cfg(test)]
    pub revealed: Vec<PathBuf>,
    /// Quit once the queue drains if no window is open.
    pub quit_when_idle: bool,
    /// Whether the Finder extension is on. `None` when this platform has
    /// none, or macOS has not registered it. Tests set this directly.
    pub finder_on: Option<bool>,
    _finder_watch: Option<Task<()>>,
    _menu_watch: Option<Task<()>>,
    /// Jobs whose result should be copied when they finish.
    automation_copies: HashSet<JobId>,
    /// The sign-in token each cloud job asked for credentials with, so one
    /// that finds it revoked signs out only that sign-in.
    cloud_tokens: HashMap<JobId, String>,
    watch: crate::automation::WatchState,
    _automations: Option<Task<()>>,
    _drain: Task<()>,
}

/// Why a conversion can't start while an update installs.
pub const INSTALLING: &str =
    "convt is installing an update and restarts in a moment. Convert again after it does.";

/// Why document support can't download or be removed while an update
/// installs: quitting for the restart would stop it.
/// How long a download onboarding started waits before retrying a network
/// or server failure, once per entry. Each retry resumes the partial file.
pub const PACK_RETRY_DELAYS: [std::time::Duration; 2] = [
    std::time::Duration::from_secs(5),
    std::time::Duration::from_secs(30),
];

pub const INSTALLING_PACK: &str =
    "convt is installing an update and restarts in a moment. Try again after it does.";

/// The app's one [`AppState`].
pub struct Shared(pub Entity<AppState>);

impl Global for Shared {}

impl AppState {
    pub(crate) fn sync_telemetry_identity(&mut self, cx: &mut Context<Self>) {
        if !self.telemetry_persisted {
            self.telemetry.set_consent(Consent::Off);
            return;
        }
        let user = self
            .account
            .session
            .as_ref()
            .and_then(|s| s.user_id.clone());
        if self.settings.telemetry_account != user {
            if self.settings.telemetry_account.is_some() {
                self.telemetry.set_consent(Consent::Off);
                self.settings.telemetry_anonymous_id = crate::telemetry::install_id();
                self.telemetry.reset_anonymous_id(
                    self.settings
                        .telemetry_anonymous_id
                        .clone()
                        .unwrap_or_default(),
                );
            }
            self.settings.telemetry_account = user.clone();
            self.telemetry.identify(user.as_deref(), &self.license);
            self.update_settings(|_| {}, cx);
        } else {
            self.telemetry.identify(user.as_deref(), &self.license);
        }
    }

    pub fn needs_telemetry_notice(&self) -> bool {
        self.settings.telemetry
            && self.settings.telemetry_notice_version < 1
            && !crate::telemetry::do_not_track()
    }

    pub fn telemetry_notice(&mut self, enabled: bool, cx: &mut Context<Self>) {
        self.update_settings(
            |s| {
                s.telemetry = enabled;
                s.telemetry_notice_version = 1;
            },
            cx,
        );
        self.observe_trial(cx);
    }

    /// Retries writing `settings.toml` after an opt-out save failed.
    pub fn retry_telemetry_save(&mut self, cx: &mut Context<Self>) {
        self.update_settings(|_| {}, cx);
    }

    fn configure_telemetry(&mut self) {
        let enabled = self.settings.telemetry
            && self.telemetry_persisted
            && self
                .settings
                .telemetry_anonymous_id
                .as_deref()
                .is_some_and(crate::telemetry::valid_id);
        let consent = if !enabled || crate::telemetry::do_not_track() {
            Consent::Off
        } else if self.needs_telemetry_notice() {
            Consent::AwaitingDisclosure
        } else {
            Consent::On
        };
        self.telemetry.set_consent(consent);
        if consent != Consent::Off && !self.telemetry_opened {
            self.telemetry
                .capture(crate::telemetry::Event::Opened, &self.license);
            self.telemetry_opened = true;
        }
    }

    pub(crate) fn observe_trial(&mut self, cx: &mut Context<Self>) {
        self.license = self.licensing.state();
        if self.needs_telemetry_notice() || (self.settings.telemetry && !self.telemetry_persisted) {
            return;
        }
        let account = self
            .account
            .session
            .as_ref()
            .and_then(|s| s.user_id.clone());
        let started = match (&self.license, account.as_deref()) {
            (client::State::AccountTrial { ends_on, .. }, Some(user)) => Some(format!(
                "{user}:{}",
                self.settings
                    .trial_cache
                    .as_ref()
                    .map_or(ends_on.as_str(), |cache| cache.ends_at.as_str())
            )),
            _ => None,
        };
        if let Some(key) = started.map(|key| format!("started:{key}"))
            && !self.settings.telemetry_trials.contains(&key)
        {
            self.telemetry
                .capture(crate::telemetry::Event::TrialStarted, &self.license);
            self.update_settings(
                |s| {
                    s.telemetry_trials.insert(key);
                },
                cx,
            );
        }
        let expired = self.settings.trial_cache.as_ref().is_some_and(|cache| {
            account.is_some()
                && !cache.ends_at.is_empty()
                && self.licensing.account_trial_expired()
                && !matches!(self.license, client::State::Licensed(_))
        });
        let key = if expired {
            account
                .as_ref()
                .zip(self.settings.trial_cache.as_ref())
                .map(|(user, cache)| format!("{user}:{}", cache.ends_at))
        } else {
            None
        };
        if let Some(key) = key.map(|key| format!("expired:{key}"))
            && !self.settings.telemetry_trials.contains(&key)
        {
            self.telemetry
                .capture(crate::telemetry::Event::TrialExpired, &self.license);
            self.update_settings(
                |s| {
                    s.telemetry_trials.insert(key);
                },
                cx,
            );
        }
    }

    pub(crate) fn upgrade_clicked(&self, source: &'static str) {
        self.telemetry
            .capture(crate::telemetry::Event::Upgrade(source), &self.license);
    }

    pub fn new(packs: Arc<dyn pack::Backend>, paths: Paths, cx: &mut Context<Self>) -> Self {
        let registry = Arc::new(packs.registry());
        let planned = Arc::new(packs.planned_registry());
        let pack = PackState {
            status: packs.status(),
            offer: packs.offer(),
            phase: PackPhase::Idle,
            removing: false,
            notice: None,
        };
        let mut errors = Vec::new();
        let mut settings = match &paths.settings {
            Some(path) => Settings::load(path).unwrap_or_else(|e| {
                errors.push(format!(
                    "Settings were not loaded: {e}. Saving a change replaces the file."
                ));
                Settings {
                    telemetry: false,
                    ..Settings::default()
                }
            }),
            None => Settings::default(),
        };
        if !settings
            .install_id
            .as_deref()
            .is_some_and(crate::telemetry::valid_id)
        {
            settings.install_id = crate::telemetry::install_id();
        }
        if !settings
            .telemetry_anonymous_id
            .as_deref()
            .is_some_and(crate::telemetry::valid_id)
        {
            settings.telemetry_anonymous_id = settings.install_id.clone();
        }
        let telemetry_ready = errors.is_empty()
            && settings.install_id.is_some()
            && paths
                .settings
                .as_ref()
                .is_some_and(|path| settings.save(path).is_ok());
        let settings_snapshot = paths.settings.as_ref().and_then(|p| std::fs::read(p).ok());
        #[cfg(not(test))]
        let telemetry = crate::telemetry::Telemetry::new(
            settings.telemetry_anonymous_id.clone().unwrap_or_default(),
            Consent::Off,
        );
        #[cfg(test)]
        let telemetry = paths.telemetry.unwrap_or_else(|| {
            crate::telemetry::Telemetry::new(
                settings.telemetry_anonymous_id.clone().unwrap_or_default(),
                Consent::Off,
            )
        });
        #[cfg(test)]
        telemetry.reset_anonymous_id(settings.telemetry_anonymous_id.clone().unwrap_or_default());
        let mut menu_error = None;
        let menu = match &paths.menu {
            Some(path) => MenuChoices::load(path).unwrap_or_else(|e| {
                menu_error = Some(format!(
                    "Right-click menu choices were not loaded: {e}. Changing one replaces the file."
                ));
                MenuChoices::default()
            }),
            None => MenuChoices::default(),
        };
        let history = paths
            .history
            .as_deref()
            .map(History::open)
            .unwrap_or_else(History::in_memory)
            .or_else(|e| {
                errors.push(format!("History is not saved this session: {e}"));
                History::in_memory()
            })
            .expect("an in-memory SQLite database opens");
        let (runner, mut rx) = Runner::new(registry.clone(), settings.concurrency());
        let drain = cx.spawn(async move |this, cx| {
            while let Some(update) = rx.next().await {
                let Ok(()) = this.update(cx, |state, cx| state.apply(update, cx)) else {
                    break;
                };
            }
        });
        let mut licensing = Licensing::new(paths.license);
        #[cfg(not(test))]
        licensing.disable_local_trial();
        let session = licensing.session();
        let cached_trial = settings
            .trial_cache
            .clone()
            .filter(|cache| cached_trial_is_valid(cache, session.is_some(), client::today()));
        licensing.set_account_trial_exact(
            cached_trial
                .as_ref()
                .map(|cache| cache.ends_at[..10].to_string()),
            cached_trial.as_ref().map(|cache| cache.ends_at.clone()),
        );
        let mut account = Account::new(paths.account_url, paths.account_api, session);
        if let Some(cache) = cached_trial {
            account.access = Some(crate::account::Access::Trial {
                ends_on: cache.ends_at[..10].to_string(),
            });
        }
        let mut state = Self {
            registry,
            planned,
            registry_generation: 0,
            documents: DocumentSummary::default(),
            packs,
            pack,
            pack_cancel: None,
            _pack_task: None,
            pack_retries: 0,
            pack_retry: None,
            runner,
            queue: Queue::default(),
            history,
            recent: Vec::new(),
            recorded: HashMap::new(),
            settings,
            telemetry,
            telemetry_opened: false,
            telemetry_persisted: telemetry_ready,
            telemetry_save_error: None,
            settings_path: paths.settings,
            settings_snapshot,
            presets: BTreeMap::new(),
            presets_dir: paths.presets,
            menu,
            menu_path: paths.menu,
            menu_generation: 0,
            menu_error,
            errors,
            license: licensing.state(),
            licensing,
            account,
            feedback: paths.feedback,
            update_config: paths.update,
            update: Update::Idle,
            _update_task: None,
            update_attempted: None,
            _update_schedule: None,
            update_manifest: None,
            updater: Default::default(),
            cloud_api: Arc::new(cloud::Http::new()),
            cloud_poll: std::time::Duration::from_secs(2),
            batch: Batch::default(),
            silent: HashSet::new(),
            #[cfg(test)]
            revealed: Vec::new(),
            quit_when_idle: false,
            finder_on: None,
            // Tests set `finder_on` themselves; a live poll would overwrite it.
            _finder_watch: if cfg!(all(target_os = "macos", not(test))) {
                Some(crate::finder::watch(cx))
            } else {
                None
            },
            // Finder reads the targets the app publishes, so a `convt menu`
            // change has to reach the app without a window opening.
            _menu_watch: if cfg!(all(target_os = "macos", not(test))) {
                Some(watch_menu(cx))
            } else {
                None
            },
            automation_copies: HashSet::new(),
            cloud_tokens: HashMap::new(),
            watch: crate::automation::WatchState::default(),
            // Tests drive the watcher themselves so a live poll cannot see
            // the real Desktop or race a fixture.
            _automations: if cfg!(not(test)) {
                Some(crate::automation::watch(cx))
            } else {
                None
            },
            _drain: drain,
        };
        state.summarize_documents();
        state.reload_presets();
        state.refresh_history();
        state.sync_telemetry_identity(cx);
        state.configure_telemetry();
        state.observe_trial(cx);
        state
    }

    /// Queues one job per file and returns their ids, in file order. Fails
    /// with the reason, for the user, when the license stops conversions.
    pub fn convert(
        &mut self,
        files: &[PathBuf],
        to: &'static Format,
        options: &Options,
        cx: &mut Context<Self>,
    ) -> Result<Vec<JobId>, String> {
        let output = self.settings.output();
        self.convert_to(files, to, options, output, cx)
    }

    /// Whether Cloud conversions can run now, and if not, why. Decided from
    /// what this computer already knows, without a network call, so windows
    /// can ask on every render.
    pub fn cloud_access(&self) -> CloudAccess {
        cloud::access(
            self.account.url(),
            self.account.session.is_some(),
            &self.license,
            client::today(),
            matches!(self.account.access, Some(crate::account::Access::Pro))
                && !self.licensing.online_pro_expired(),
        )
    }

    /// Like [`Self::convert_to`], but runs on convt's cloud. The caller has
    /// checked [`Self::cloud_access`] and the user's consent; this checks
    /// both again.
    pub fn convert_in_cloud(
        &mut self,
        files: &[PathBuf],
        to: &'static Format,
        options: &Options,
        output: Output,
        cx: &mut Context<Self>,
    ) -> Result<Vec<JobId>, String> {
        // Quitting after the install would cut the upload or download off.
        if self.installing() {
            return Err(INSTALLING.into());
        }
        if let Some(reason) = self.cloud_access().reason() {
            return Err(reason);
        }
        if !self.settings.cloud_consent {
            return Err("Agree to upload files to convt's cloud before converting there.".into());
        }
        // Cloud access above already authorized paid accounts (including
        // Desktop + Cloud accounts without a local Pro key); refresh license
        // state for telemetry without gating Cloud on a local key.
        self.observe_trial(cx);
        let Some(session) = self.account.session.clone() else {
            return Err(CloudAccess::SignedOut.reason().unwrap_or_default());
        };
        // One credential serves the whole batch while it lasts.
        let batch = Arc::new(cloud::Cloud {
            api: self.cloud_api.clone(),
            credentials: cloud::Credentials::new(self.account.api(), session.token.clone()),
            poll: self.cloud_poll,
            link_reuse: cloud::LINK_REUSE,
        });
        let output = absolute_output(output);
        let ids = files
            .iter()
            .map(|file| {
                let job = Job {
                    input: file.clone(),
                    to,
                    options: options.clone(),
                    output: output.clone(),
                };
                let id = self.queue.add_cloud(&job);
                self.cloud_tokens.insert(id, session.token.clone());
                self.runner.submit_cloud_tracked(
                    id,
                    job,
                    batch.clone(),
                    self.telemetry.conversion(&self.license),
                );
                id
            })
            .collect();
        cx.notify();
        Ok(ids)
    }

    /// Replaces the cloud client and how often it polls, for tests.
    #[cfg(test)]
    pub fn set_cloud_api(&mut self, api: Arc<dyn cloud::CloudApi>, poll: std::time::Duration) {
        self.cloud_api = api;
        self.cloud_poll = poll;
    }

    /// [`Self::convert`] with an output other than the one in Settings.
    pub fn convert_to(
        &mut self,
        files: &[PathBuf],
        to: &'static Format,
        options: &Options,
        output: Output,
        cx: &mut Context<Self>,
    ) -> Result<Vec<JobId>, String> {
        self.queue_jobs(files, to, options, output, false, cx)
    }

    fn queue_jobs(
        &mut self,
        files: &[PathBuf],
        to: &'static Format,
        options: &Options,
        output: Output,
        silent: bool,
        cx: &mut Context<Self>,
    ) -> Result<Vec<JobId>, String> {
        // Quitting after the install would stop them.
        if self.installing() {
            return Err(INSTALLING.into());
        }
        if let Some(reason) = self.documents_locked() {
            let native = self.packs.registry_without_documents();
            if files.iter().any(|f| {
                format_by_extension(f)
                    .is_some_and(|from| pack::uses_pack(&self.registry, &native, from, to))
            }) {
                return Err(reason.into());
            }
        }
        let allowed = self.licensing.begin_conversion();
        self.license = self.licensing.state();
        self.observe_trial(cx);
        if let Err(blocked) = allowed {
            cx.notify();
            return Err(blocked.to_string());
        }
        // Retry runs from history, maybe after a restart in another working
        // directory, so a relative folder must not keep its meaning open.
        let output = absolute_output(output);
        let ids = files
            .iter()
            .map(|file| {
                let job = Job {
                    input: file.clone(),
                    to,
                    options: options.clone(),
                    output: output.clone(),
                };
                let id = self.queue.add(&job);
                if silent {
                    self.silent.insert(id);
                }
                self.runner
                    .submit_tracked(id, job, self.telemetry.conversion(&self.license));
                id
            })
            .collect();
        cx.notify();
        Ok(ids)
    }

    /// The format the popover's drop bar converts `file` to: the default for
    /// its kind, if the file can reach it.
    pub fn default_target(&self, file: &Path) -> Option<&'static Format> {
        let from = format_by_extension(file)?;
        let to = self.settings.defaults.get(Kind::of_file(file, from)?)?;
        (from.id != to.id && self.registry.targets(from).contains(&to)).then_some(to)
    }

    /// The default format all of `files` share, when each reaches it only
    /// with the document pack.
    fn pack_default(&self, files: &[PathBuf]) -> Option<&'static Format> {
        let mut shared = None;
        for file in files {
            let from = format_by_extension(file)?;
            let to = self.settings.defaults.get(Kind::of(from)?)?;
            if shared.is_some_and(|s| s != to) || !self.pack_targets(from).contains(&to) {
                return None;
            }
            shared = Some(to);
        }
        shared
    }

    /// Converts files (and the files directly inside folders) to their
    /// default formats right away. Files with no usable default come back in
    /// [`Added::ask`] so the caller can ask what to do with them.
    pub fn add_files(&mut self, paths: &[PathBuf], cx: &mut Context<Self>) -> Added {
        let expanded = expand_keeping_documents(&self.registry, paths);
        let mut added = Added {
            errors: expanded.unreadable,
            ..Added::default()
        };
        // One batch per target, in the order the targets first appear.
        let mut groups: Vec<(&'static Format, Vec<PathBuf>)> = Vec::new();
        let mut files = expanded.files;
        let mut seen = std::collections::HashSet::new();
        files.retain(|f| seen.insert(f.clone()));
        for file in files {
            match self.default_target(&file) {
                Some(to) => match groups.iter_mut().find(|(t, _)| *t == to) {
                    Some((_, files)) => files.push(file),
                    None => groups.push((to, vec![file])),
                },
                None => added.ask.push(file),
            }
        }
        added.ask_to = self.pack_default(&added.ask);
        for (to, files) in groups {
            match self.convert(&files, to, &Options::default(), cx) {
                Ok(ids) => added.jobs.extend(ids),
                Err(e) => {
                    added.errors.push(e);
                    break;
                }
            }
        }
        added
    }

    /// Converts a request that named its target, in place and without a
    /// window. Fails, with the reason, when the request needs a window to ask:
    /// the target is unknown or unreachable, a file can't be converted, or
    /// the license stops conversions.
    pub fn convert_silently(
        &mut self,
        request: &Request,
        cx: &mut Context<Self>,
    ) -> Result<Vec<JobId>, String> {
        if !request.auto_start() {
            return Err("This request needs a window.".into());
        }
        let expanded = expand(&self.registry, &request.files);
        if let Some(e) = expanded.unreadable.first() {
            return Err(e.clone());
        }
        let targets = common_targets(&self.registry, &expanded.files);
        let (to, options) = resolve(self, request.to.as_deref(), request.preset.as_deref())?;
        let to = to.ok_or("The preset doesn't name a format.")?;
        if expanded.files.is_empty()
            || !targets.unsupported.is_empty()
            || !targets.formats.contains(&to)
        {
            return Err(format!(
                "Not every file can become {}.",
                to.extension().to_uppercase()
            ));
        }
        // "In place" means next to the original, whatever Settings says.
        let ids = self.queue_jobs(
            &expanded.files,
            to,
            &options,
            Output::Beside,
            !request.show_progress,
            cx,
        )?;
        if crate::ui::only_hud_open(cx) {
            // Nothing else keeps the app open, so quit once the files are done.
            self.quit_when_idle = true;
        }
        Ok(ids)
    }

    /// Runs a finished conversion again with the same input, target, options
    /// and output. Records from before setups were kept use the defaults.
    pub fn retry(
        &mut self,
        input: &Path,
        to: &'static Format,
        setup: Option<&Setup>,
        cx: &mut Context<Self>,
    ) -> Result<Vec<JobId>, String> {
        let files = [input.to_path_buf()];
        match setup {
            Some(setup) if setup.cloud => {
                self.convert_in_cloud(&files, to, &setup.options, setup.output.clone(), cx)
            }
            Some(setup) => self.convert_to(&files, to, &setup.options, setup.output.clone(), cx),
            None => self.convert(&files, to, &Options::default(), cx),
        }
    }

    /// Whether some conversion this registry offers reads documents: the
    /// document pack or a LibreOffice on this computer is in use. Markdown,
    /// data and subtitle files convert without either, so Word files decide.
    pub fn documents_supported(&self) -> bool {
        self.documents.supported
    }

    /// Why documents can't convert right now, if the pack they use is
    /// being removed or replaced.
    pub fn documents_locked(&self) -> Option<&'static str> {
        if self.pack.removing {
            Some("Document support is being removed, so documents can't convert right now.")
        } else if matches!(self.pack.phase, PackPhase::Working(_))
            && matches!(self.pack.status, pack::Status::Installed(_))
        {
            Some(
                "Document support is being reinstalled. Documents can convert again once it's done.",
            )
        } else {
            None
        }
    }

    /// Whether a conversion that runs the document pack is converting or
    /// waiting to.
    fn documents_converting(&self) -> bool {
        let mut waiting = self
            .queue
            .entries
            .iter()
            .filter(|e| !e.status.is_finished())
            .peekable();
        if waiting.peek().is_none() {
            return false;
        }
        let native = self.packs.registry_without_documents();
        waiting.any(|e| {
            format_by_extension(&e.input)
                .is_some_and(|from| pack::uses_pack(&self.registry, &native, from, e.to))
        })
    }

    /// Starts downloading and installing the document pack on a worker
    /// thread. Only a click asks for it, the Download button or onboarding's
    /// Yes (`ui::pack`); nothing else may start a network request. `retries`:
    /// how many times a network or server failure tries again by itself,
    /// which only onboarding's background download does. A reinstall waits
    /// until no document is converting, since it replaces the files those
    /// conversions run.
    pub fn download_pack(&mut self, retries: usize, cx: &mut Context<Self>) {
        if matches!(self.pack.phase, PackPhase::Working(_))
            || self.pack.removing
            || !self.pack.offer.configured
        {
            return;
        }
        if self.installing() {
            self.pack.notice = Some(INSTALLING_PACK.into());
            cx.notify();
            return;
        }
        if matches!(self.pack.status, pack::Status::Installed(_)) && self.documents_converting() {
            self.pack.notice =
                Some("Wait for the document conversions to finish, then download it again.".into());
            cx.notify();
            return;
        }
        let cancel = Arc::new(AtomicBool::new(false));
        self.pack_cancel = Some(cancel.clone());
        self.pack_retries = retries.min(PACK_RETRY_DELAYS.len());
        self.pack.phase = PackPhase::Working(pack::Progress::Download {
            bytes: 0,
            total: None,
        });
        self.pack.notice = None;
        let backend = self.packs.clone();
        let (tx, rx) = unbounded();
        std::thread::Builder::new()
            .name("convt-pack".into())
            .spawn(move || {
                let result = backend.install(
                    &|progress| drop(tx.unbounded_send(PackEvent::Progress(progress))),
                    &|| cancel.load(Ordering::Relaxed),
                );
                let _ = tx.unbounded_send(PackEvent::Installed(result));
            })
            .expect("spawn the pack thread");
        self.follow_pack(rx, cx);
        cx.notify();
    }

    /// Stops the download, or the wait before its next try. The partial
    /// file stays for the next try.
    pub fn cancel_pack_download(&mut self, cx: &mut Context<Self>) {
        if let Some(cancel) = &self.pack_cancel {
            cancel.store(true, Ordering::Relaxed);
        }
        // A failure already on its way must not start another try.
        self.pack_retries = 0;
        if self.pack_retry.take().is_some() {
            self.pack_cancel = None;
            self.pack.phase = PackPhase::Failed(Failure {
                kind: pack::FailureKind::Cancelled,
                message: "cancelled before trying again".into(),
            });
            cx.notify();
        }
    }

    /// Whether a background download is waiting to try again.
    #[cfg(test)]
    pub fn pack_retry_pending(&self) -> bool {
        self.pack_retry.is_some()
    }

    /// Tries a failed background download again after its wait.
    fn retry_pack(&mut self, failure: Failure, cx: &mut Context<Self>) {
        self.pack_retry = None;
        let retries = self.pack_retries.saturating_sub(1);
        // `download_pack` starts only from a settled phase; if it can't
        // start now (an update installing, a removal), the failure stands.
        self.pack.phase = PackPhase::Failed(failure);
        self.download_pack(retries, cx);
        cx.notify();
    }

    /// Removes the document pack, once no document is converting.
    pub fn remove_pack(&mut self, cx: &mut Context<Self>) -> Result<(), String> {
        if matches!(self.pack.phase, PackPhase::Working(_)) || self.pack.removing {
            return Err("Wait for the download to finish first.".into());
        }
        if self.installing() {
            self.pack.notice = Some(INSTALLING_PACK.into());
            cx.notify();
            return Err(INSTALLING_PACK.into());
        }
        if self.documents_converting() {
            let error = "Wait for the document conversions to finish, then remove it.";
            self.pack.notice = Some(error.into());
            cx.notify();
            return Err(error.into());
        }
        self.pack.removing = true;
        self.pack.notice = None;
        // Nothing may start LibreOffice from the folder being deleted.
        self.registry = Arc::new(self.packs.registry_without_documents());
        self.planned = Arc::new(self.packs.planned_registry());
        self.registries_changed();
        let backend = self.packs.clone();
        let (tx, rx) = unbounded();
        std::thread::Builder::new()
            .name("convt-pack".into())
            .spawn(move || {
                let _ = tx.unbounded_send(PackEvent::Removed(backend.remove()));
            })
            .expect("spawn the pack thread");
        self.follow_pack(rx, cx);
        cx.notify();
        Ok(())
    }

    fn follow_pack(
        &mut self,
        mut rx: futures::channel::mpsc::UnboundedReceiver<PackEvent>,
        cx: &mut Context<Self>,
    ) {
        self._pack_task = Some(cx.spawn(async move |this, cx| {
            while let Some(event) = rx.next().await {
                let Ok(()) = this.update(cx, |state, cx| state.pack_event(event, cx)) else {
                    break;
                };
            }
        }));
    }

    fn pack_event(&mut self, event: PackEvent, cx: &mut Context<Self>) {
        match event {
            PackEvent::Progress(progress) => {
                if matches!(self.pack.phase, PackPhase::Working(_)) {
                    self.pack.phase = PackPhase::Working(progress);
                }
            }
            PackEvent::Installed(Err(failure))
                if self.pack_retries > 0
                    && pack::transient(failure.kind)
                    && !self
                        .pack_cancel
                        .as_ref()
                        .is_some_and(|c| c.load(Ordering::Relaxed)) =>
            {
                // Keep showing the download while it waits to resume.
                let delay = PACK_RETRY_DELAYS[PACK_RETRY_DELAYS.len() - self.pack_retries];
                self.pack_retry = Some(cx.spawn(async move |this, cx| {
                    cx.background_executor().timer(delay).await;
                    let _ = this.update(cx, |state, cx| state.retry_pack(failure, cx));
                }));
            }
            PackEvent::Installed(result) => {
                self.pack_cancel = None;
                self.pack_retries = 0;
                self.pack.phase = match result {
                    Ok(_) => PackPhase::Done,
                    Err(failure) => PackPhase::Failed(failure),
                };
                self.rebuild_registry();
            }
            PackEvent::Removed(result) => {
                self.pack.removing = false;
                self.pack.phase = PackPhase::Idle;
                self.pack.notice = result.err();
                self.rebuild_registry();
            }
        }
        cx.notify();
    }

    /// Reads the pack status again, offline, and rebuilds the registry if it
    /// changed, such as after `convt pack install` in a terminal.
    pub fn refresh_pack(&mut self, cx: &mut Context<Self>) {
        if matches!(self.pack.phase, PackPhase::Working(_)) || self.pack.removing {
            return;
        }
        if self.packs.status() != self.pack.status {
            self.rebuild_registry();
            cx.notify();
        }
    }

    fn rebuild_registry(&mut self) {
        self.pack.status = self.packs.status();
        self.registry = Arc::new(self.packs.registry());
        self.planned = Arc::new(self.packs.planned_registry());
        self.registries_changed();
    }

    /// Hands the new registry to the jobs and tells windows and cards.
    fn registries_changed(&mut self) {
        self.runner.set_registry(self.registry.clone());
        self.registry_generation += 1;
        self.summarize_documents();
    }

    fn summarize_documents(&mut self) {
        // Markdown, data and subtitle files convert without the pack or a
        // system LibreOffice, so Word files decide.
        let supported =
            convt_core::format_by_id("docx").is_some_and(|f| !self.registry.targets(f).is_empty());
        let worth_offering = self.pack.offer.configured
            && !matches!(self.pack.status, pack::Status::Installed(_))
            && !supported;
        self.documents = DocumentSummary {
            supported,
            worth_offering,
            adds: String::new(),
        };
        self.documents.adds = self.what_the_pack_adds();
    }

    /// What the pack adds and what works without it, for the Activity card
    /// and Settings.
    pub fn pack_adds(&self) -> &str {
        &self.documents.adds
    }

    /// The registry with the document pack, when this build has a pack to
    /// download. A build without one never advertises what it would add.
    pub fn planned_registry(&self) -> Option<&Registry> {
        self.pack.offer.configured.then_some(&*self.planned)
    }

    /// What `files` can become now or after installing the document pack.
    pub fn targets_with_pack(&self, files: &[PathBuf]) -> Targets {
        targets_with_pack(&self.registry, self.planned_registry(), files)
    }

    /// The formats a file of `from` reaches only with the document pack.
    pub fn pack_targets(&self, from: &'static Format) -> Vec<&'static Format> {
        let Some(planned) = self.planned_registry() else {
            return Vec::new();
        };
        let now = self.registry.targets(from);
        planned
            .targets(from)
            .into_iter()
            .filter(|to| !now.contains(to))
            .collect()
    }

    /// The registry right-click menus are built from: with the document
    /// pack's targets when it can be downloaded, so a document still gets
    /// its menu and the click lands on the pack's offer.
    pub fn menu_registry(&self) -> &Registry {
        self.planned_registry().unwrap_or(&self.registry)
    }

    /// What the pack adds and what works without it, from the registries, so
    /// the words never promise a conversion this build doesn't have.
    fn what_the_pack_adds(&self) -> String {
        let f = |id| convt_core::format_by_id(id).expect("a known format");
        let (pdf, png, txt, docx) = (f("pdf"), f("png"), f("txt"), f("docx"));
        let mut adds = "Adds Word, Excel, PowerPoint and OpenDocument files".to_string();
        if self.pack_targets(pdf).contains(&docx) {
            adds.push_str(", and PDF to Word");
        }
        adds.push('.');
        let now = |from, to| self.registry.targets(from).contains(&to);
        let free: Vec<&str> = [
            (now(png, pdf), "images to PDF"),
            (now(pdf, png), "PDF to images"),
            (now(pdf, txt), "PDF to text"),
        ]
        .into_iter()
        .filter_map(|(works, what)| works.then_some(what))
        .collect();
        let free = match free.as_slice() {
            [] => return adds,
            [one] => one.to_string(),
            [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
        };
        let mut free = free;
        free[..1].make_ascii_uppercase();
        format!("{adds} {free} already work without it.")
    }

    /// Whether to point people at the document pack: this build can download
    /// it and nothing on this computer converts documents yet.
    pub fn pack_worth_offering(&self) -> bool {
        self.documents.worth_offering
    }

    /// Finds `expected` in `rules`, preferring `index` when it still matches
    /// so external `Edit TOML` insertions or removals cannot shift an action
    /// onto a different rule.
    fn resolve_automation_index(
        rules: &[crate::settings::Automation],
        index: usize,
        expected: &crate::settings::Automation,
    ) -> Option<usize> {
        if rules.get(index) == Some(expected) {
            Some(index)
        } else {
            rules.iter().position(|r| r == expected)
        }
    }

    /// Switches an automation rule on or off.
    pub fn set_automation(&mut self, index: usize, enabled: bool, cx: &mut Context<Self>) {
        let Some(expected) = self.settings.automations.get(index).cloned() else {
            return;
        };
        self.update_settings(
            |s| {
                if let Some(i) = Self::resolve_automation_index(&s.automations, index, &expected) {
                    s.automations[i].enabled = enabled;
                }
            },
            cx,
        );
    }

    /// Whether a finished automation should copy its result.
    pub fn set_automation_copy(&mut self, index: usize, copy: bool, cx: &mut Context<Self>) {
        let Some(expected) = self.settings.automations.get(index).cloned() else {
            return;
        };
        self.update_settings(
            |s| {
                if let Some(i) = Self::resolve_automation_index(&s.automations, index, &expected) {
                    let rule = &mut s.automations[i];
                    rule.copy_to_clipboard = Some(copy);
                    rule.detail = if copy {
                        "copy to clipboard".into()
                    } else {
                        "save beside original".into()
                    };
                }
            },
            cx,
        );
    }

    /// Appends a new automation rule and saves settings.
    pub fn add_automation(&mut self, rule: crate::settings::Automation, cx: &mut Context<Self>) {
        self.update_settings(|s| s.automations.push(rule), cx);
    }

    /// Removes an automation rule by index and saves settings.
    pub fn remove_automation(&mut self, index: usize, cx: &mut Context<Self>) {
        let Some(expected) = self.settings.automations.get(index).cloned() else {
            return;
        };
        self.update_settings(
            |s| {
                if let Some(i) = Self::resolve_automation_index(&s.automations, index, &expected) {
                    s.automations.remove(i);
                }
            },
            cx,
        );
    }

    /// Points an automation rule at a specific folder and saves settings.
    /// `expected` lets async callers (like the folder picker) pin the exact
    /// rule they opened for even if external TOML edits shifted indices while
    /// the dialog was open.
    pub fn set_automation_folder(
        &mut self,
        index: usize,
        expected: Option<crate::settings::Automation>,
        folder: PathBuf,
        cx: &mut Context<Self>,
    ) {
        let Some(expected) = expected.or_else(|| self.settings.automations.get(index).cloned())
        else {
            return;
        };
        self.update_settings(
            |s| {
                if let Some(i) = Self::resolve_automation_index(&s.automations, index, &expected) {
                    s.automations[i].folder = Some(folder);
                }
            },
            cx,
        );
    }

    /// Whether this instance is backed by a `settings.toml` file on disk.
    pub fn ensure_settings_file_exists_hint(&self) -> bool {
        self.settings_path.is_some()
    }

    /// Path to `settings.toml`, creating it with the current settings if it
    /// hasn't been written yet so "Edit config" opens a real file.
    pub fn ensure_settings_file(&mut self) -> Option<PathBuf> {
        let path = self.settings_path.clone()?;
        if !path.exists()
            && let Err(e) = self.settings.save(&path)
        {
            tracing::warn!(error = %e, "could not write settings file before opening");
        }
        Some(path)
    }

    /// Picks up external edits to `settings.toml` (such as via Edit TOML) so
    /// rules added on disk run and survive subsequent in-app toggles.
    /// Returns `Err` if the external edit is invalid TOML so callers can
    /// surface the parse error without clobbering the user's file.
    fn reload_external_automations(&mut self) -> Result<bool, String> {
        let Some(path) = &self.settings_path else {
            return Ok(false);
        };
        let Ok(bytes) = std::fs::read(path) else {
            return Ok(false);
        };
        if self.settings_snapshot.as_deref() == Some(bytes.as_slice()) {
            return Ok(false);
        }
        match Settings::load(path) {
            Ok(disk) => {
                self.settings_snapshot = Some(bytes);
                if disk.automations != self.settings.automations {
                    self.settings.automations = disk.automations;
                    Ok(true)
                } else {
                    Ok(false)
                }
            }
            Err(e) => Err(format!("External settings edit could not be read: {e}")),
        }
    }

    /// Lists each watched folder and converts new matching files. Tests call
    /// this twice after writing a file: once to see it, once after it is
    /// the same size.
    pub fn poll_automations(&mut self, cx: &mut Context<Self>) {
        match self.reload_external_automations() {
            Ok(true) => cx.notify(),
            Ok(false) => {}
            Err(e) => {
                if !self.errors.contains(&e) {
                    self.errors.push(e);
                    cx.notify();
                }
            }
        }
        let rules = self.settings.automations.clone();
        let ready = self.watch.drain_ready(&rules);
        for (index, path) in ready {
            let Some(rule) = rules.get(index) else {
                continue;
            };
            let Some(to) = format_by_id(&rule.to) else {
                continue;
            };
            let Some(from) = format_by_extension(&path) else {
                continue;
            };
            if !self.registry.targets(from).contains(&to) {
                continue;
            }
            let copy = rule.copies_to_clipboard();
            match self.convert(std::slice::from_ref(&path), to, &Options::default(), cx) {
                Ok(ids) => {
                    if copy {
                        self.automation_copies.extend(ids);
                    }
                }
                Err(e) => self.errors.push(e),
            }
        }
    }

    /// Verifies and stores a license key.
    pub fn activate(&mut self, key: &str, cx: &mut Context<Self>) -> Result<License, String> {
        let result = self.licensing.activate(key).map_err(|e| e.to_string());
        self.license = self.licensing.state();
        if let Ok(license) = &result {
            self.telemetry.capture(
                crate::telemetry::Event::Activated(license.plan),
                &self.license,
            );
        }
        self.reselect_update(cx);
        cx.notify();
        result
    }

    /// Removes the license from this machine.
    pub fn deactivate(&mut self, cx: &mut Context<Self>) -> Result<(), String> {
        let result = self.licensing.deactivate();
        self.license = self.licensing.state();
        self.reselect_update(cx);
        cx.notify();
        result
    }

    pub fn cancel(&mut self, id: JobId) {
        self.runner.cancel(id);
    }

    pub fn entry(&self, id: JobId) -> Option<&Entry> {
        self.queue.get(id)
    }

    /// The history record id written when `job` finished, if recorded.
    pub fn record_id(&self, job: JobId) -> Option<i64> {
        self.recorded.get(&job).copied()
    }

    /// Whether this build checks licenses.
    pub fn license_enforced(&self) -> bool {
        self.licensing.enforced()
    }

    fn apply(&mut self, update: crate::jobs::Update, cx: &mut Context<Self>) {
        if let Some(entry) = self.queue.apply(update).cloned() {
            // Silent jobs count toward the batch summary and its notification
            // like any other, but are never revealed: the file manager that
            // asked is already showing the folder.
            let silent = self.silent.remove(&entry.id);
            let cloud_token = self.cloud_tokens.remove(&entry.id);
            // Revoked from the dashboard: sign out here too, so Settings
            // offers Sign in instead of an account that can't convert.
            let revoked = matches!(&entry.status, Status::Failed(e) if e.kind == "cloud_signed_out")
                && cloud_token.is_some()
                && self.account.session.as_ref().map(|s| &s.token) == cloud_token.as_ref();
            if revoked {
                self.forget_revoked_session(cx);
            }
            // The HUD shows how a silent job ended, unless it was closed
            // or couldn't open; then the notification tells.
            if !(silent && crate::ui::hud_follows(entry.id, cx)) {
                self.batch.outside_hud += 1;
            }
            let batch = &mut self.batch;
            let mut sizes = crate::history::Sizes::default();
            let outcome = match &entry.status {
                Status::Done(outputs) => {
                    batch.done += 1;
                    if self.automation_copies.remove(&entry.id) {
                        cx.write_to_clipboard(crate::clipboard::clipboard_item(outputs));
                    }
                    if !silent
                        && self.settings.reveal_when_done
                        && let Some(first) = outputs.first()
                    {
                        // GPUI's test platform can't reveal files.
                        #[cfg(not(test))]
                        cx.reveal_path(first);
                        #[cfg(test)]
                        self.revealed.push(first.clone());
                    }
                    let size = |path: &Path| std::fs::metadata(path).ok().map(|m| m.len());
                    sizes = crate::history::Sizes {
                        input: size(&entry.input),
                        output: outputs
                            .iter()
                            .map(|out| size(out))
                            .sum::<Option<u64>>()
                            .filter(|_| !outputs.is_empty()),
                    };
                    Outcome::Done(outputs.clone())
                }
                Status::Failed(e) => {
                    self.automation_copies.remove(&entry.id);
                    batch.failed += 1;
                    Outcome::Failed(e.message.clone())
                }
                _ => {
                    batch.cancelled += 1;
                    Outcome::Cancelled
                }
            };
            match self
                .history
                .add_sized(&entry.input, entry.to.id, &entry.setup, &outcome, sizes)
            {
                Ok(id) => {
                    self.recorded.insert(entry.id, id);
                }
                Err(e) => {
                    tracing::warn!(error = %e, "could not record history");
                }
            }
            self.refresh_history();
            if self.queue.active() == 0 {
                self.batch_finished(cx);
            }
        }
        cx.notify();
    }

    fn batch_finished(&mut self, cx: &mut Context<Self>) {
        let batch = std::mem::take(&mut self.batch);
        let in_background = cx.active_window().is_none();
        if self.settings.notifications
            && in_background
            && batch.outside_hud > 0
            && let Some((title, body)) = batch.summary()
        {
            cx.show_system_notification(SystemNotification {
                tag: "convt-batch".into(),
                title: title.into(),
                body: body.into(),
                actions: Vec::new(),
            });
        }
        self.maybe_quit_after_hud(cx);
    }

    /// Quits once silent conversions are done and nothing keeps convt open:
    /// no tray icon, no window, nothing converting. While the HUD shows the
    /// result it stays up for its few seconds, so Copy and Show can be
    /// clicked; once it closes, `last_window_closed` (main.rs) quits, as it
    /// does after any last window, so the HUD needs no quit of its own.
    pub fn maybe_quit_after_hud(&mut self, cx: &mut Context<Self>) {
        if self.quit_when_idle
            && !crate::ui::hud_open(cx)
            && crate::ui::only_hud_open(cx)
            && self.queue.active() == 0
            && !crate::tray::keeps_running(self.settings.menu_bar_icon, cx)
        {
            crate::menu::quit(cx);
        }
    }

    fn refresh_history(&mut self) {
        self.recent = self.history.recent(RECENT).unwrap_or_else(|e| {
            tracing::warn!(error = %e, "could not read history");
            Vec::new()
        });
    }

    /// Clears some finished conversions from Activity, such as one day's,
    /// and the finished jobs the list no longer shows.
    pub fn clear_records(&mut self, ids: &[i64], cx: &mut Context<Self>) {
        self.queue.clear_finished();
        if let Err(e) = self.history.remove(ids) {
            self.errors.push(format!("History was not cleared: {e}"));
        }
        self.refresh_history();
        cx.notify();
    }

    pub fn reload_presets(&mut self) {
        self.presets = match &self.presets_dir {
            Some(dir) => match Preset::load_dir(dir) {
                Ok(map) => map
                    .into_iter()
                    .map(|(name, p)| (name, p.map_err(|e| e.to_string())))
                    .collect(),
                Err(e) => {
                    self.errors.push(format!("Presets were not loaded: {e}"));
                    BTreeMap::new()
                }
            },
            None => BTreeMap::new(),
        };
    }

    /// Presets that loaded, by name.
    pub fn valid_presets(&self) -> impl Iterator<Item = (&String, &Preset)> {
        self.presets
            .iter()
            .filter_map(|(n, p)| p.as_ref().ok().map(|p| (n, p)))
    }

    pub fn preset(&self, name: &str) -> Result<&Preset, String> {
        match self.presets.get(name) {
            Some(Ok(p)) => Ok(p),
            Some(Err(e)) => Err(e.clone()),
            None => Err(format!("There is no preset named \"{name}\".")),
        }
    }

    pub fn save_preset(
        &mut self,
        name: &str,
        preset: &Preset,
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        if !valid_preset_name(name) {
            return Err("Use letters, numbers, spaces, - and _ for the name.".into());
        }
        preset.options.validate().map_err(|e| e.to_string())?;
        let dir = self
            .presets_dir
            .as_ref()
            .ok_or("There is no config folder to save presets in.")?;
        write_atomic(
            &dir.join(format!("{name}.toml")),
            preset.to_toml().as_bytes(),
        )
        .map_err(|e| format!("The preset was not saved: {e}"))?;
        self.reload_presets();
        cx.notify();
        Ok(())
    }

    pub fn delete_preset(&mut self, name: &str, cx: &mut Context<Self>) -> Result<(), String> {
        let dir = self
            .presets_dir
            .as_ref()
            .ok_or("There is no presets folder.")?;
        match std::fs::remove_file(dir.join(format!("{name}.toml"))) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                return Err(format!("The preset was not deleted: {e}"));
            }
            _ => {}
        }
        self.reload_presets();
        cx.notify();
        Ok(())
    }

    /// Applies a settings change and saves it.
    pub fn update_settings(&mut self, change: impl FnOnce(&mut Settings), cx: &mut Context<Self>) {
        let was_persisted = self.telemetry_persisted;
        let before_telemetry = self.settings.telemetry;
        // Preserve valid external automation edits (e.g. from Edit TOML) made
        // since our last load/save before applying an in-app change. If the
        // file on disk was edited into invalid TOML, surface the parse error
        // instead of silently overwriting it.
        let external_err = self.reload_external_automations().err();
        change(&mut self.settings);
        if !self.settings.telemetry {
            self.telemetry.set_consent(Consent::Off);
        }
        self.runner.set_concurrency(self.settings.concurrency());
        let saved = if let Some(err) = external_err {
            Some(Err(err))
        } else {
            self.settings_path
                .as_ref()
                .map(|path| self.settings.save(path).map_err(|e| e.to_string()))
        };
        self.telemetry_persisted = matches!(saved, Some(Ok(())));
        match saved {
            Some(Err(e)) => {
                self.errors.push(format!("Settings were not saved: {e}"));
                if !self.settings.telemetry
                    && (before_telemetry || !was_persisted || self.telemetry_save_error.is_some())
                {
                    self.telemetry_save_error = Some(format!(
                        "Off for this session, but the change could not be saved: {e}"
                    ));
                } else if self.settings.telemetry {
                    self.telemetry_save_error = None;
                }
            }
            Some(Ok(())) => {
                self.telemetry_save_error = None;
                self.settings_snapshot = self
                    .settings_path
                    .as_ref()
                    .and_then(|p| std::fs::read(p).ok());
            }
            None => {}
        }
        if !was_persisted && self.telemetry_persisted {
            self.sync_telemetry_identity(cx);
        }
        self.configure_telemetry();
        cx.notify();
    }

    /// Changes the right-click menu lists and saves them.
    /// Starts from the saved file, so a `convt menu` change made while the
    /// app runs is kept.
    pub fn update_menu(&mut self, change: impl FnOnce(&mut MenuChoices), cx: &mut Context<Self>) {
        if let Some(path) = &self.menu_path
            && let Ok(saved) = MenuChoices::load(path)
        {
            self.menu = saved;
        }
        change(&mut self.menu);
        self.menu_generation += 1;
        self.menu_error = match &self.menu_path {
            Some(path) => self
                .menu
                .save(path)
                .err()
                .map(|e| format!("Right-click menu choices were not saved: {e}")),
            None => None,
        };
        cx.notify();
    }

    /// Reads the menu choices again, so a `convt menu` change made while the
    /// app runs shows in Settings and reaches the Finder menu.
    pub fn reload_menu(&mut self, cx: &mut Context<Self>) {
        let Some(path) = &self.menu_path else {
            return;
        };
        match MenuChoices::load(path) {
            Ok(saved) if saved != self.menu => {
                self.menu = saved;
                self.menu_generation += 1;
                self.menu_error = None;
                cx.notify();
            }
            Ok(_) => {
                if self.menu_error.take().is_some() {
                    cx.notify();
                }
            }
            Err(e) => {
                let error = format!(
                    "Right-click menu choices were not loaded: {e}. Changing one replaces the file."
                );
                if self.menu_error.as_ref() != Some(&error) {
                    self.menu_error = Some(error);
                    cx.notify();
                }
            }
        }
    }

    /// [`Self::update_settings`] for a change that must reach the disk, such
    /// as the update check's rollback guard. If saving fails, the change is
    /// undone and the error returned.
    pub fn save_settings_now(
        &mut self,
        change: impl FnOnce(&mut Settings),
        cx: &mut Context<Self>,
    ) -> Result<(), String> {
        let before = self.settings.clone();
        change(&mut self.settings);
        if let Some(path) = &self.settings_path
            && let Err(e) = self.settings.save(path)
        {
            self.settings = before;
            cx.notify();
            return Err(e.to_string());
        }
        cx.notify();
        Ok(())
    }
}

/// Reads `menu.toml` again every couple of seconds, so a `convt menu` change
/// reaches the Finder menu while the app runs.
fn watch_menu(cx: &mut Context<AppState>) -> Task<()> {
    cx.spawn(async move |this, cx| {
        loop {
            cx.background_executor()
                .timer(std::time::Duration::from_secs(2))
                .await;
            if this.update(cx, |s, cx| s.reload_menu(cx)).is_err() {
                break;
            }
        }
    })
}

fn cached_trial_is_valid(cache: &crate::settings::TrialCache, signed_in: bool, today: i64) -> bool {
    signed_in
        && date::to_days(&cache.fetched_on).is_some_and(|fetched| {
            // `get` because a hand-edited value may not split at byte 10.
            cache
                .ends_at
                .get(..10)
                .and_then(date::to_days)
                .is_some_and(|ends| ends <= fetched + 8 && ends >= fetched && fetched <= today)
        })
}

/// The target and options a request or a picker selection resolves to.
pub fn resolve(
    state: &AppState,
    to: Option<&str>,
    preset: Option<&str>,
) -> Result<(Option<&'static Format>, Options), String> {
    let preset = preset.map(|name| state.preset(name)).transpose()?;
    let to = to
        .or(preset.and_then(|p| p.to.as_deref()))
        .map(|id| format_by_id(id).ok_or_else(|| format!("Unknown format \"{id}\".")))
        .transpose()?;
    let options = preset.map(|p| p.options.clone()).unwrap_or_default();
    Ok((to, options))
}

pub fn shared(cx: &App) -> Entity<AppState> {
    cx.global::<Shared>().0.clone()
}

pub fn file_name(path: &Path) -> SharedString {
    path.file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
        .into()
}

/// `output` with its folder made absolute and canonical. A folder that
/// doesn't exist yet is made absolute against the working directory.
fn absolute_output(output: Output) -> Output {
    fn absolute(dir: &Path) -> PathBuf {
        std::fs::canonicalize(dir)
            .or_else(|_| std::path::absolute(dir))
            .unwrap_or_else(|_| dir.to_path_buf())
    }
    match output {
        Output::Beside => Output::Beside,
        Output::Dir(dir) => Output::Dir(absolute(&dir)),
        Output::Exact(path) => match (path.parent(), path.file_name()) {
            (Some(dir), Some(name)) if !dir.as_os_str().is_empty() => {
                Output::Exact(absolute(dir).join(name))
            }
            _ => Output::Exact(absolute(Path::new(".")).join(&path)),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summaries() {
        let b = |done, failed, cancelled| {
            Batch {
                done,
                failed,
                cancelled,
                outside_hud: 0,
            }
            .summary()
        };
        assert_eq!(b(0, 0, 3), None);
        assert_eq!(b(1, 0, 0).unwrap().1, "Converted 1 file.");
        assert_eq!(b(2, 1, 0).unwrap().1, "Converted 2 files; 1 file failed.");
        assert_eq!(b(0, 2, 0).unwrap().0, "Conversion failed");
    }

    #[test]
    fn cached_account_trials_need_a_session_and_a_short_fetch_window() {
        let today = date::to_days("2026-10-08").unwrap();
        let valid = crate::settings::TrialCache {
            ends_at: "2026-10-14T12:00:00Z".into(),
            fetched_on: "2026-10-08".into(),
        };
        assert!(cached_trial_is_valid(&valid, true, today));
        assert!(!cached_trial_is_valid(&valid, false, today));
        assert!(!cached_trial_is_valid(
            &crate::settings::TrialCache {
                ends_at: "2099-01-01T00:00:00Z".into(),
                fetched_on: "2026-10-08".into(),
            },
            true,
            today,
        ));
        // A malformed saved value is rejected, not sliced mid-character.
        for ends_at in ["123456789é", "2026-10-1", ""] {
            let cache = crate::settings::TrialCache {
                ends_at: ends_at.into(),
                fetched_on: "2026-10-08".into(),
            };
            assert!(!cached_trial_is_valid(&cache, true, today), "{ends_at}");
        }
    }

    #[test]
    fn preset_names() {
        for good in ["web", "Web 2048", "a_b-c"] {
            assert!(valid_preset_name(good), "{good}");
        }
        for bad in ["", "../x", "a/b", " x", "x ", "-x", "é", &"x".repeat(65)] {
            assert!(!valid_preset_name(bad), "{bad}");
        }
    }

    #[test]
    fn targets_intersect_in_first_file_order() {
        let registry = convt_engines::default_registry();
        let png = PathBuf::from("/x/a.png");
        let jpg = PathBuf::from("/x/b.JPG");
        let odd = PathBuf::from("/x/c.unknown");
        let t = common_targets(&registry, &[png.clone(), jpg.clone(), odd.clone()]);
        assert_eq!(t.unsupported, [odd]);
        let alone = registry.targets(format_by_id("png").unwrap());
        // Every common target is offered for both, in png's order.
        let jpeg_targets = registry.targets(format_by_id("jpeg").unwrap());
        let expected: Vec<_> = alone
            .into_iter()
            .filter(|f| jpeg_targets.contains(f))
            .collect();
        assert_eq!(t.formats, expected);
        assert!(t.formats.iter().any(|f| f.id == "webp"));
        assert_eq!(common_targets(&registry, &[]), Targets::default());
    }

    #[test]
    fn default_target_splits_photos_from_other_images() {
        let registry = convt_engines::default_registry();
        let settings = Settings::default();
        let state_target = |file: &str| {
            let from = format_by_extension(Path::new(file))?;
            let to = settings
                .defaults
                .get(Kind::of_file(Path::new(file), from)?)?;
            (from.id != to.id && registry.targets(from).contains(&to)).then_some(to.id)
        };
        assert_eq!(state_target("share.webp"), Some("jpeg"));
        assert_eq!(state_target("Screenshot 1.webp"), Some("png"));
        assert_eq!(state_target("diagram.svg"), Some("png"));
        assert_eq!(state_target("icon.bmp"), Some("png"));
        assert_eq!(state_target("already.png"), None);
        assert_eq!(state_target("already.jpg"), None);
        let heic = format_by_id("heic").unwrap();
        if registry.targets(heic).iter().any(|f| f.id == "jpeg") {
            assert_eq!(state_target("IMG_2041.heic"), Some("jpeg"));
            assert_eq!(state_target("Screenshot 1.heic"), Some("png"));
        }
    }
}
