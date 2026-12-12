import { afterAll, beforeAll, expect, test } from "bun:test";
import { importSigningKey, hashApiKey } from "@convt/license";
import { freshDatabase, type TestDatabase } from "../../src/testing";
import { runSeed, fixtureId } from "../../src/seed";
import { createApiKey, revokeApiKey, cloudAllowance } from "../../src/queries/cloud";
let tdb: TestDatabase;
beforeAll(async () => {
  tdb = await freshDatabase();
  const { db } = await tdb.open("owner");
  await runSeed(db, new Date(), await importSigningKey(crypto.getRandomValues(new Uint8Array(32))));
});
afterAll(async () => {
  await tdb?.drop();
});
test("keys are hashed, owner checked, revocable and enrollment required", async () => {
  const { db } = await tdb.open("web");
  const { client } = await tdb.open("owner");
  const created = await createApiKey(db, fixtureId("usr", "pro"), "integration key");
  expect(created.key).toStartWith("cvt_live_");
  const row = (await client.query("select secret_hash from api_keys where id=$1", [created.id]))
    .rows[0];
  expect(new Uint8Array(row.secret_hash)).toEqual(await hashApiKey(created.key));
  expect(await revokeApiKey(db, fixtureId("usr", "api"), created.id)).toBe(false);
  expect(await revokeApiKey(db, fixtureId("usr", "pro"), created.id)).toBe(true);
  expect(await revokeApiKey(db, fixtureId("usr", "pro"), created.id)).toBe(false);
  await expect(createApiKey(db, fixtureId("usr", "new"), "refused")).rejects.toThrow(
    "payment method",
  );
});
test("annual Pro allowance is monthly and API cap exposes settled plus reserved", async () => {
  const { db } = await tdb.open("web");
  expect((await cloudAllowance(db, fixtureId("usr", "pro"), "pro")).limit).toBe(50_000_000_000);
  expect((await cloudAllowance(db, fixtureId("usr", "trial"), "pro")).allowed).toBe(false);
  const api = await cloudAllowance(db, fixtureId("usr", "pro"), "api");
  expect(api.allowed).toBe(true);
  expect(api.limit).toBeGreaterThan(0);
  expect(api.used).toBeGreaterThan(0);
});

test("online Pro counts only the account's Pro bytes and open reservations, even after a paid switch", async () => {
  const { db } = await tdb.open("web");
  const { client } = await tdb.open("owner");
  const id = fixtureId("usr", "new");
  const other = fixtureId("usr", "trial");
  await client.query(
    `insert into usage_events (id,user_id,kind,quantity,amount_cents,occurred_at,corrects) values
      ('use_web',$1,'pro_bytes',100,0,now(),null),
      ('use_fix',$1,'correction',-20,0,now(),'use_web'),
      ('use_old_web',$1,'pro_bytes',456,0,now()-interval '2 months',null),
      ('use_other_web',$2,'pro_bytes',333,0,now(),null)`,
    [id, other],
  );
  await client.query(
    `insert into cloud_jobs (id,user_id,source,input_format,target_format,reserved_bytes,expires_at) values
      ('job_web',$1,'web','png','jpeg',120,now()+interval '1 day'),
      ('job_other_web',$2,'web','png','jpeg',999,now()+interval '1 day'),
      ('job_api',$1,'api','png','jpeg',777,now()+interval '1 day')`,
    [id, other],
  );
  expect((await cloudAllowance(db, other, "pro", id)).allowed).toBe(false);
  const usage = { allowed: true, used: 80, reserved: 120, limit: 50_000_000_000 };
  expect(await cloudAllowance(db, id, "pro", id)).toMatchObject({ ...usage, state: "online_pro" });
  expect((await cloudAllowance(db, id, "pro")).allowed).toBe(false);
  await client.query(
    `insert into subscriptions (id,user_id,email,kind,interval,status,provider_subscription_id,current_period_start,current_period_end)
      select 'sub_switch',id,email,'pro','month','active','paid_switch',now(),now()+interval '1 month' from users where id=$1`,
    [id],
  );
  expect(await cloudAllowance(db, id, "pro")).toMatchObject({ ...usage, state: "active" });
});
