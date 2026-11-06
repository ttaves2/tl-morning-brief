// Checks the Service Bus entity checker. Run: node scripts/test-servicebus-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["jsonc.js", "servicebus-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, duration, words } = window.ServiceBusEntities;
const where = out => out.findings.map(f => `${f.level} ${f.name} ${f.where}`);
const NEVER = "P10675199DT2H48M5.4775807S";
const Q = "Microsoft.ServiceBus/Namespaces/Queues", ID = "/subscriptions/x/resourceGroups/rg/providers/Microsoft.ServiceBus/namespaces/ns";

// Durations: ISO 8601 as ARM and az write them; TimeSpan.MaxValue reads as never; years, months and .NET's form are refused.
assert.equal(duration("PT1M"), 60);
assert.equal(duration("P1DT3M4S"), 86400 + 184);
assert.equal(duration("P2W"), 14 * 86400);
assert.equal(words(duration(NEVER)), "never");
assert.equal(words(duration("P428DT3H11M2S")), "428 days 3 hours 11 minutes 2 seconds");
for (const v of ["P1Y", "P1M", "00:01:00", "PT", "P", "", "1 minute"]) assert.equal(duration(v), null, v);

// Real Azure responses recorded by the Azure CLI's tests (MIT; source in the file). Each finding was checked by hand
// against its body: the ReceiveDisabled/SendDisabled states, 7-minute and 428-day TTLs without dead-lettering on expiry,
// test entities set to auto-delete, and the queue and subscription that forward. A chain that ends is not a loop.
let out = analyze(readFileSync(new URL("./fixtures/servicebus/azure-cli-recordings.json", import.meta.url), "utf8"));
assert.equal(out.entities.length, 11);
assert.deepEqual(out.entities.map(e => e.kind).join(","), "queue,queue,queue,queue,queue,topic,topic,topic,subscription,subscription,subscription");
assert.deepEqual(where(out), [
  "warn sb-queuecli2000005 status", "warn sb-queuecli2000006 autoDeleteOnIdle", "warn sb-queuecli2000006 status", "warn sb-queuecli000004 autoDeleteOnIdle",
  "warn sb-topiccli000004/Subscriptions/sb-subscli000011 deadLetteringOnMessageExpiration", "warn sb-topiccli000004/Subscriptions/sb-subscli000011 status",
  "warn sb-topiccli000004/Subscriptions/sb-subscli000012 autoDeleteOnIdle", "warn sb-topiccli000004/Subscriptions/sb-subscli000009 deadLetteringOnMessageExpiration",
  "warn sb-topiccli000004/Subscriptions/sb-subscli000009 autoDeleteOnIdle",
  "info sb-queuecli2000005 forwardTo", "info sb-queuecli2000005 forwardDeadLetteredMessagesTo",
  "info sb-topiccli000004/Subscriptions/sb-subscli000011 forwardTo", "info sb-topiccli000004/Subscriptions/sb-subscli000011 forwardDeadLetteredMessagesTo"]);
assert.deepEqual(out.entities[8], { kind: "subscription", name: "sb-topiccli000004/Subscriptions/sb-subscli000011", lock: "1 minute", deliveries: "8", ttl: "428 days 3 hours 11 minutes 2 seconds", expiry: "dropped", dlq: "0", forward: "sb-topiccli000006", status: "ReceiveDisabled" });
assert.match(out.findings.find(f => f.where === "status" && /2000005/.test(f.name)).text, /SendDisabled: senders get an exception; receivers still drain it/);

// The same entities flattened, as az prints them, give the same findings.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/servicebus/azure-cli-recordings.json", import.meta.url), "utf8"));
const flat = fixture.value.map(({ properties, ...rest }) => ({ ...rest, ...properties }));
assert.deepEqual(where(analyze(JSON.stringify(flat))), where(out));
// Keys in any case, as ARM accepts them.
assert.deepEqual(where(analyze(JSON.stringify({ NAME: "q", TYPE: Q, Properties: { MaxDeliveryCount: 1 } }))), ["warn q maxDeliveryCount"]);

// A default queue (as az creates one) has nothing to say.
const plain = { name: "orders", type: Q, id: `${ID}/queues/orders`, lockDuration: "PT1M", maxDeliveryCount: 10, defaultMessageTimeToLive: NEVER, deadLetteringOnMessageExpiration: false,
  autoDeleteOnIdle: NEVER, requiresDuplicateDetection: false, duplicateDetectionHistoryTimeWindow: "PT10M", requiresSession: false, status: "Active",
  countDetails: { activeMessageCount: 3, deadLetterMessageCount: 0, transferDeadLetterMessageCount: 0 } };
out = analyze(JSON.stringify(plain));
assert.deepEqual(out.findings, []);
assert.deepEqual(out.entities[0], { kind: "queue", name: "orders", lock: "1 minute", deliveries: "10", ttl: "never", expiry: "nothing expires", dlq: "0", forward: "", status: "Active" });
const q = extra => analyze(JSON.stringify({ ...plain, ...extra }));

// Expiry: dropped unless dead-lettering on expiration is on; sessions expire together; seconds-long TTLs.
assert.deepEqual(where(q({ defaultMessageTimeToLive: "P1D" })), ["warn orders deadLetteringOnMessageExpiration"]);
assert.equal(q({ defaultMessageTimeToLive: "P1D" }).entities[0].expiry, "dropped");
assert.deepEqual(where(q({ defaultMessageTimeToLive: "P1D", deadLetteringOnMessageExpiration: true })), []);
assert.deepEqual(where(q({ defaultMessageTimeToLive: "P1D", deadLetteringOnMessageExpiration: true, requiresSession: true })), ["info orders requiresSession"]);
assert.ok(where(q({ defaultMessageTimeToLive: "PT20S" })).includes("warn orders defaultMessageTimeToLive"));

// Locks and deliveries.
assert.deepEqual(where(q({ lockDuration: "PT5M" })), []);
assert.deepEqual(where(q({ lockDuration: "PT6M" })), ["warn orders lockDuration"]);
assert.deepEqual(where(q({ maxDeliveryCount: 1 })), ["warn orders maxDeliveryCount"]);

// Dead letters waiting, with the path to receive them from; a subscription's path goes through its topic.
out = q({ countDetails: { deadLetterMessageCount: 37, transferDeadLetterMessageCount: 2 } });
assert.match(out.findings[0].text, /37 messages are in the dead-letter queue.*orders\/\$deadletterqueue/);
assert.match(out.findings[1].text, /orders\/\$Transfer\/\$DeadLetterQueue/);
assert.equal(out.entities[0].dlq, "37 (+2 transfer)");
out = analyze(JSON.stringify({ id: `${ID}/topics/prices/subscriptions/web`, name: "web", type: "Microsoft.ServiceBus/Namespaces/Topics/Subscriptions", properties: { countDetails: { deadLetterMessageCount: 1 } } }));
assert.match(out.findings[0].text, /1 message is in .*prices\/Subscriptions\/web\/\$deadletterqueue/);

// Auto-delete, duplicate detection, status.
assert.deepEqual(where(q({ autoDeleteOnIdle: "PT2M" })), ["warn orders autoDeleteOnIdle"]);
assert.match(q({ autoDeleteOnIdle: "PT2M" }).findings[0].text, /below Learn's minimum of 5 minutes/);
assert.match(q({ autoDeleteOnIdle: "P7D" }).findings[0].text, /CanNotDelete lock .* does not stop it/);
assert.deepEqual(where(q({ requiresDuplicateDetection: true, duplicateDetectionHistoryTimeWindow: "P3D" })), ["info orders duplicateDetectionHistoryTimeWindow"]);
assert.deepEqual(where(q({ requiresDuplicateDetection: true, duplicateDetectionHistoryTimeWindow: "PT10S" })), ["warn orders duplicateDetectionHistoryTimeWindow"]);
assert.deepEqual(where(q({ requiresDuplicateDetection: true, enablePartitioning: true })), ["info orders requiresDuplicateDetection"]);
assert.match(q({ status: "Disabled" }).findings[0].text, /sends and receives both fail/);
assert.match(analyze(JSON.stringify({ name: "t", type: "Microsoft.ServiceBus/Namespaces/Topics", status: "Disabled" })).findings[0].text, /senders get an exception/);

// Forwarding between pasted entities: sessions at the source, a disabled or self-deleting destination, hops, loops.
const fq = (name, props) => ({ type: "queues", name, properties: props });
const forwards = list => where(analyze(JSON.stringify({ resources: [{ type: "Microsoft.ServiceBus/namespaces", name: "ns", resources: list }] })));
assert.deepEqual(forwards([fq("a", { forwardTo: "b", requiresSession: true }), fq("b", {})]), ["warn a forwardTo"]);
assert.deepEqual(forwards([fq("a", { forwardTo: "b" }), fq("b", { status: "SendDisabled" })]), ["warn a forwardTo", "warn b status", "info a forwardTo"]);
assert.deepEqual(forwards([fq("a", { forwardTo: "b" }), fq("b", { autoDeleteOnIdle: "P2D" })]), ["warn a forwardTo", "warn b autoDeleteOnIdle", "info a forwardTo"]);
const chain = n => Array.from({ length: n + 1 }, (_, i) => fq(`q${i}`, i < n ? { forwardTo: `q${i + 1}` } : {}));
// A mixed ARM deployment must not join equally named queues across namespaces/providers.
const scoped = (ns, name, props={}) => ({type:Q, id:`${ID.replace('/ns','/'+ns)}/queues/${name}`,name,properties:props});
let scopedOut=analyze(JSON.stringify([scoped('one','a',{forwardTo:'b'}),scoped('two','b',{forwardTo:'a',status:'Disabled'})]));
assert.ok(!scopedOut.findings.some(f=>/loop|is Disabled, so/.test(f.text)), 'no cross-namespace inference');
scopedOut=analyze(JSON.stringify({resources:[{type:'Microsoft.ServiceBus/namespaces',name:'one',resources:[fq('a',{forwardTo:'b'})]},
  {type:'Microsoft.ServiceBus/namespaces',name:'two',resources:[fq('b',{status:'Disabled'})]}]}));
assert.ok(!scopedOut.findings.some(f=>/is Disabled, so/.test(f.text)), 'nested namespace context stays separate');
scopedOut=analyze(JSON.stringify([scoped('one','a',{forwardTo:'b'}),scoped('one','b',{status:'Disabled'})]));
assert.ok(scopedOut.findings.some(f=>/is Disabled, so/.test(f.text)), 'same namespace still resolves');
assert.throws(()=>analyze(JSON.stringify({type:'Microsoft.Storage/storageAccounts/queueServices/queues',name:'storage/default/q',properties:{}})),/No Service Bus/);
assert.throws(()=>analyze(JSON.stringify({id:'/providers/Microsoft.Storage/storageAccounts/x/queueServices/default/queues/q'})),/No Service Bus/);
assert.ok(!forwards(chain(4)).some(w => w.startsWith("warn")), "four hops is allowed");
assert.deepEqual(forwards(chain(5)).filter(w => w.startsWith("warn")), ["warn q0 forwardTo"]);
assert.deepEqual(forwards([fq("a", { forwardTo: "b" }), fq("b", { forwardTo: "a" })]).filter(w => w.startsWith("warn")), ["warn a forwardTo", "warn b forwardTo"]);
assert.match(analyze(JSON.stringify([fq("a", { forwardTo: "b" }), fq("b", { forwardTo: "a" })])).findings[0].text, /loop/);
assert.deepEqual(where(analyze(JSON.stringify(fq("a", { forwardDeadLetteredMessagesTo: "audit" })))), ["info a forwardDeadLetteredMessagesTo"]);

// A subscription living longer than its topic: the shorter TTL applies.
out = analyze(JSON.stringify({ value: [{ id: `${ID}/topics/t`, name: "t", type: "Microsoft.ServiceBus/Namespaces/Topics", properties: { defaultMessageTimeToLive: "PT1H" } },
  { id: `${ID}/topics/t/subscriptions/s`, name: "s", type: "Microsoft.ServiceBus/Namespaces/Topics/Subscriptions", properties: { defaultMessageTimeToLive: "P1D", deadLetteringOnMessageExpiration: true } }] }));
assert.deepEqual(where(out), ["info t/Subscriptions/s defaultMessageTimeToLive"]);

// ARM templates: expressions are left alone, unreadable durations are named, comments are accepted.
assert.deepEqual(where(analyze('{ // a template\n "resources": [ { "type": "Microsoft.ServiceBus/namespaces/queues", "name": "[concat(parameters(\'ns\'), \'/q\')]", "properties": { "lockDuration": "[parameters(\'lock\')]", "defaultMessageTimeToLive": "[variables(\'ttl\')]", "forwardTo": "[parameters(\'next\')]" } } ] }')), []);
assert.deepEqual(where(q({ lockDuration: "00:01:00" })), ["warn orders lockDuration"]);

// Refusals.
assert.throws(() => analyze(" "), /Paste the JSON/);
assert.throws(() => analyze("{ nope"), /Not valid JSON/);
assert.throws(() => analyze('{"name":"ns","type":"Microsoft.ServiceBus/namespaces","sku":{"name":"Standard"}}'), /No Service Bus queue, topic or subscription/);

// Wiring.
assert.equal(window.ServiceBusEntities.links().length, 12);
assert.match(readFileSync(new URL("../public/servicebus-tools.html", import.meta.url), "utf8"), /servicebus-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="servicebus-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/servicebus +\/servicebus-tools +302$/m);

console.log("Service Bus OK — durations, real az recordings, expiry, locks, deliveries, dead letters, auto-delete, duplicate detection, status and forwarding.");
