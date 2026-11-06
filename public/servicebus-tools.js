// Service Bus entity settings: queues, topics and subscriptions as `az servicebus ... show`/`list` prints them (flat), as
// ARM/REST returns them (`properties`), or as an ARM template declares them. Keys are matched case-insensitively. Each rule
// comes from Microsoft Learn's Service Bus pages, read 2026-11-05: locks, dead-letter queues, expiration, duplicate detection,
// autoforwarding, sessions and entity status. Durations are ISO 8601 (what ARM, az and Bicep use); comments are allowed
// (shared jsonc.js), since ARM templates allow them.
window.ServiceBusEntities = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/azure/service-bus-messaging/";
  const SRC = {
    lock: LEARN + "message-transfers-locks-settlement#renew-locks",
    delivery: LEARN + "service-bus-dead-letter-queues#maximum-delivery-count",
    dlq: LEARN + "service-bus-dead-letter-queues#path-to-the-dead-letter-queue",
    tdlq: LEARN + "service-bus-dead-letter-queues#path-to-the-transfer-dead-letter-queue",
    expiry: LEARN + "message-expiration#entity-level-expiration",
    autoDelete: LEARN + "message-expiration#temporary-entities",
    sessionExpiry: LEARN + "message-sessions#message-expiration",
    dedupe: LEARN + "duplicate-detection#duplicate-detection-window-size",
    dedupeKey: LEARN + "duplicate-detection#how-it-works",
    forward: LEARN + "service-bus-auto-forwarding#autoforwarding-considerations",
    forwardIdle: LEARN + "service-bus-auto-forwarding#decouple-message-senders-from-receivers",
    status: LEARN + "entity-suspend"
  };
  const NEVER_DAYS = 10675199; // TimeSpan.MaxValue, P10675199DT2H48M5.4775807S: the default "never" in ARM and az output
  const MIN = 60, HOUR = 3600, DAY = 86400;

  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const lower = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  const isExpr = v => typeof v === "string" && /^\s*\[/.test(v) && !/^\s*\[\[/.test(v); // ARM template expression

  // ISO 8601 duration in seconds; null when unreadable. Years and months are refused: they have no fixed length.
  function duration(v) {
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(String(v ?? "").trim());
    if (!m || /^PT?$/i.test(String(v).trim())) return null;
    const [, w = 0, d = 0, h = 0, mi = 0, s = 0] = m;
    return +w * 7 * DAY + +d * DAY + +h * HOUR + +mi * MIN + +s;
  }
  const never = s => s != null && s >= NEVER_DAYS * DAY;
  function words(s) {
    if (s == null) return "unreadable";
    if (never(s)) return "never";
    const parts = [[Math.floor(s / DAY), "day"], [Math.floor(s % DAY / HOUR), "hour"], [Math.floor(s % HOUR / MIN), "minute"], [Math.round(s % MIN * 1000) / 1000, "second"]];
    const out = parts.filter(([n]) => n).map(([n, u]) => `${n} ${u}${n === 1 ? "" : "s"}`);
    return out.length ? out.join(" ") : "0 seconds";
  }

  // What the pasted object is: from its type, else its id, else the settings it carries.
  function kindOf(type, id, p) {
    // Full ARM types/IDs identify the provider. Storage queues are not Service Bus queues.
    if (type.includes("/") && !/^Microsoft\.ServiceBus\/namespaces\/(?:queues|topics|topics\/subscriptions)$/i.test(type)) return "";
    if (!type && id && !/\/providers\/Microsoft\.ServiceBus\/namespaces\//i.test(id)) return "";
    const t = /(?:^|\/)(queues|topics|subscriptions)$/i.exec(type || "");
    if (t) return t[1].toLowerCase().slice(0, -1);
    const i = /\/(queues|topics|subscriptions)\/[^/]+$/i.exec(id || "");
    if (i) return i[1].toLowerCase().slice(0, -1);
    if ("deadletteringonfilterevaluationexceptions" in p) return "subscription";
    if ("supportordering" in p || "subscriptioncount" in p) return "topic";
    if ("lockduration" in p || "maxdeliverycount" in p || "requiresduplicatedetection" in p) return "queue";
    return "";
  }

  function collect(node, out, parent = {}) {
    if (Array.isArray(node)) { node.forEach(n => collect(n, out, parent)); return; }
    if (!isObj(node)) return;
    const top = lower(node);
    const p = { ...top, ...(isObj(top.properties) ? lower(top.properties) : {}) };
    const rawType = String(top.type || ""), id = String(top.id || ""), name = String(top.name ?? "(unnamed)");
    const type = rawType && !rawType.includes(".") && parent.type ? `${parent.type}/${rawType}` : rawType;
    const fullName = rawType && !rawType.includes(".") && parent.name ? `${parent.name}/${name}` : name;
    const nsId = /^(.*\/providers\/Microsoft\.ServiceBus\/namespaces\/[^/]+)(?:\/|$)/i.exec(id)?.[1];
    const scope = nsId ? `id:${nsId.toLowerCase()}` : parent.scope ||
      (/^Microsoft\.ServiceBus\/namespaces(?:\/|$)/i.test(type) && !isExpr(fullName) ? `name:${fullName.split("/")[0].toLowerCase()}` : "");
    const kind = kindOf(type, id, p);
    if (kind) out.push({ kind, p, id, name: kind === "subscription" ? fullName : name, scope });
    for (const key of ["value", "resources"]) if (Array.isArray(top[key])) collect(top[key], out, key === "resources" ? {type, name: fullName, scope} : parent);
  }

  // The path a receiver uses for the dead-letter queue: <queue> or <topic>/Subscriptions/<subscription>.
  function path(e) {
    const m = /\/topics\/([^/]+)\/subscriptions\/([^/]+)$/i.exec(e.id);
    if (m) return `${m[1]}/Subscriptions/${m[2]}`;
    const parts = e.name.split("/");
    return e.kind === "subscription" && parts.length >= 2 ? `${parts[parts.length - 2]}/Subscriptions/${parts[parts.length - 1]}` : parts[parts.length - 1];
  }
  const short = name => String(name).split("/").pop().toLowerCase();
  function destination(from, to, all) {
    const matches = all.filter(x => x.kind !== "subscription" && x.scope === from.scope && short(x.name) === to.toLowerCase());
    // Ambiguous or unidentifiable namespaces cannot justify a cross-entity finding.
    return matches.length === 1 ? matches[0] : null;
  }

  function check(e, all, add) {
    const p = e.p, label = isExpr(e.name) ? e.name : e.kind === "subscription" ? path(e) : e.name.split("/").pop();
    const say = (level, where, text, url) => add(level, e.kind, label, where, text, url);
    const read = key => (p[key] === undefined || isExpr(p[key]) ? undefined : duration(p[key]));
    const bad = key => p[key] !== undefined && !isExpr(p[key]) && duration(p[key]) == null;
    for (const key of ["lockDuration", "defaultMessageTimeToLive", "autoDeleteOnIdle", "duplicateDetectionHistoryTimeWindow"])
      if (bad(key.toLowerCase())) say("warn", key,`"${p[key.toLowerCase()]}" is not an ISO 8601 duration this tool can read (days, hours, minutes and seconds, such as PT1M or P7D).`, SRC.expiry);
    const receives = e.kind !== "topic";

    const ttl = read("defaultmessagetimetolive"), finite = ttl != null && !never(ttl);
    const row = { kind: e.kind, name: label, lock: "", deliveries: "", ttl: p.defaultmessagetimetolive === undefined ? "" : isExpr(p.defaultmessagetimetolive) ? "(expression)" : words(ttl), expiry: "", dlq: "", forward: "" };

    if (receives) {
      const lock = read("lockduration");
      row.lock = p.lockduration === undefined ? "" : isExpr(p.lockduration) ? "(expression)" : words(lock);
      if (lock != null && lock > 5 * MIN) say("warn", "lockDuration", `The lock is ${words(lock)}; Learn's maximum is 5 minutes. Longer processing needs lock renewal (the processor's automatic renewal, or RenewMessageLock).`, SRC.lock);
      const max = Number(p.maxdeliverycount);
      if (p.maxdeliverycount !== undefined && !isExpr(p.maxdeliverycount)) row.deliveries = String(p.maxdeliverycount);
      if (max === 1) say("warn", "maxDeliveryCount", "Max delivery count is 1: the first abandon or expired lock moves a message to the dead-letter queue, so a transient failure is never retried.", SRC.delivery);

      // On expiry: dead-lettered only if the flag is on; otherwise dropped. "Never" expires nothing either way.
      const dl = p.deadletteringonmessageexpiration === true;
      row.expiry = !finite ? (ttl == null ? "" : "nothing expires") : dl ? "dead-lettered" : "dropped";
      if (finite && !dl && p.deadletteringonmessageexpiration !== undefined && !isExpr(p.deadletteringonmessageexpiration))
        say("warn", "deadLetteringOnMessageExpiration", `Messages expire after ${words(ttl)} and dead-lettering on expiration is off, so expired messages are dropped without a trace. Turn it on to keep them in the dead-letter queue.`, SRC.expiry);
      if (finite && p.requiressession === true)
        say("info", "requiresSession", `Sessions with a ${words(ttl)} time to live: Learn says one expired message in a session expires every message in that session.`, SRC.sessionExpiry);

      const counts = isObj(p.countdetails) ? lower(p.countdetails) : {};
      const dlq = Number(counts.deadlettermessagecount) || 0, tdlq = Number(counts.transferdeadlettermessagecount) || 0;
      if (counts.deadlettermessagecount !== undefined) row.dlq = String(dlq) + (tdlq ? ` (+${tdlq} transfer)` : "");
      if (dlq) say("warn", "countDetails", `${dlq} message${dlq === 1 ? " is" : "s are"} in the dead-letter queue. Nothing cleans it up and time to live does not apply there: receive from ${path(e)}/$deadletterqueue and check each DeadLetterReason.`, SRC.dlq);
      if (tdlq) say("warn", "countDetails", `${tdlq} message${tdlq === 1 ? "" : "s"} could not be forwarded and wait in the transfer dead-letter queue: ${path(e)}/$Transfer/$DeadLetterQueue.`, SRC.tdlq);

      // Autoforwarding.
      const to = typeof p.forwardto === "string" && p.forwardto && !isExpr(p.forwardto) ? p.forwardto : "";
      if (to) {
        row.forward = to;
        if (p.requiressession === true) say("warn", "forwardTo", "Sessions and autoforwarding together: Learn says a session-enabled queue or subscription cannot be the source of autoforwarding, and setting ForwardTo on it fails.", SRC.forward);
        else say("info", "forwardTo", `Forwards to ${to}. No receiver can connect here; if ${to} is full, disabled or deleted, messages stay in this entity's dead-letter queue.`, SRC.forward);
        const dest = destination(e, to, all);
        if (dest) {
          const st = String(dest.p.status || "");
          if (/^(disabled|senddisabled)$/i.test(st)) say("warn", "forwardTo", `${to} is ${st}, so everything forwarded to it is dead-lettered here instead.`, SRC.forward);
          const idle = dest.p.autodeleteonidle === undefined || isExpr(dest.p.autodeleteonidle) ? null : duration(dest.p.autodeleteonidle);
          if (idle != null && !never(idle)) say("warn", "forwardTo", `${to} deletes itself after ${words(idle)} idle. Learn advises against auto-delete on a forwarding destination: once it is gone, every forward from here fails.`, SRC.forwardIdle);
        }
        // Hops: each forward adds one; a chain longer than four hops dead-letters.
        // By name, since a destination is named, not linked. A chain that reaches an entity it already passed is a loop.
        let hops = 0, cur = e, loop = false; const seen = new Set();
        while (cur) {
          const key = cur.kind === "subscription" ? path(cur).toLowerCase() : short(cur.name);
          if (seen.has(key)) { loop = true; break; }
          seen.add(key);
          const next = typeof cur.p.forwardto === "string" ? cur.p.forwardto.toLowerCase() : "";
          if (!next) break;
          hops++;
          cur = destination(cur, next, all);
        }
        if (loop) say("warn", "forwardTo", "These entities forward in a loop; each pass adds a hop, so messages end up dead-lettered.", SRC.forward);
        else if (hops > 4) say("warn", "forwardTo", `The forwarding chain from here is ${hops} hops; messages that pass more than four are dead-lettered (MaxTransferHopCountExceeded).`, SRC.forward);
      }
      const dto = typeof p.forwarddeadletteredmessagesto === "string" && !isExpr(p.forwarddeadletteredmessagesto) ? p.forwarddeadletteredmessagesto : "";
      if (dto) say("info", "forwardDeadLetteredMessagesTo", `Dead-lettered messages are moved on to ${dto}: look for failures there, not in this entity's dead-letter queue.`, SRC.forward);
    }

    // Time to live on the entity.
    if (ttl != null && ttl < MIN) say("warn", "defaultMessageTimeToLive", `Messages expire after ${words(ttl)}. Learn: a TTL of seconds can expire messages before receivers get them.`, SRC.expiry);
    if (e.kind === "subscription" && finite) {
      const topic = all.find(x => x.kind === "topic" && x.id && e.id.toLowerCase().startsWith(x.id.toLowerCase() + "/subscriptions/"));
      const topicTtl = topic && topic.p.defaultmessagetimetolive !== undefined ? duration(topic.p.defaultmessagetimetolive) : null;
      if (topicTtl != null && topicTtl < ttl) say("info", "defaultMessageTimeToLive", `The topic's time to live (${words(topicTtl)}) is shorter than this subscription's, and the shorter one applies.`, SRC.expiry);
    }

    // Auto-delete when idle.
    const idle = read("autodeleteonidle");
    if (idle != null && !never(idle)) {
      if (idle < 5 * MIN) say("warn", "autoDeleteOnIdle", `Auto-delete after ${words(idle)} idle is below Learn's minimum of 5 minutes.`, SRC.autoDelete);
      else say("warn", "autoDeleteOnIdle", `This ${e.kind} deletes itself, with its messages, after ${words(idle)} without a client operation. A CanNotDelete lock on the namespace does not stop it. Meant for test and reply entities: check that this is one.`, SRC.autoDelete);
    }

    // Duplicate detection.
    if (p.requiresduplicatedetection === true) {
      const win = read("duplicatedetectionhistorytimewindow");
      if (win != null && (win < 20 || win > 7 * DAY)) say("warn", "duplicateDetectionHistoryTimeWindow", `A ${words(win)} window is outside Learn's range of 20 seconds to 7 days.`, SRC.dedupe);
      else if (win != null && win > DAY) say("info", "duplicateDetectionHistoryTimeWindow", `Duplicate detection remembers message ids for ${words(win)}. Learn: the window directly affects throughput, so keep it as small as the resend scenario allows.`, SRC.dedupe);
      if (p.enablepartitioning === true) say("info", "requiresDuplicateDetection", "Partitioned with duplicate detection: uniqueness is MessageId plus PartitionKey, not MessageId alone.", SRC.dedupeKey);
    }

    // Status.
    const st = String(p.status || "");
    const STATUS = {
      disabled: e.kind === "topic" ? "senders get an exception" : e.kind === "subscription" ? "receivers get an exception" : "sends and receives both fail; messages are kept",
      senddisabled: "senders get an exception; receivers still drain it",
      receivedisabled: "receivers get an exception; messages keep arriving and wait"
    };
    if (STATUS[st.toLowerCase()]) say("warn", "status", `Status is ${st}: ${STATUS[st.toLowerCase()]}.`, SRC.status);
    row.status = st;
    return row;
  }

  const LEVELS = ["high", "warn", "info"];
  function analyze(text) {
    const src = String(text || "").replace(/^﻿/, "");
    if (!src.trim()) throw new Error("Paste the JSON for a Service Bus queue, topic or subscription.");
    if (src.length > 1000000) throw new Error("Paste under 1,000,000 characters.");
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(src)); } catch (e) { throw new Error(`Not valid JSON, even allowing comments: ${e.message}`); }
    const entities = [];
    collect(doc, entities);
    if (!entities.length) throw new Error("No Service Bus queue, topic or subscription found. Paste az servicebus queue show (or topic, or topic subscription) output, a REST/ARM response, or an ARM template.");
    const findings = [];
    const add = (level, kind, name, where, msg, url) => findings.push({ level, kind, name, where, text: msg, url });
    const rows = entities.map(e => check(e, entities, add));
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
    return { entities: rows, findings };
  }

  const links = () => [...new Set(Object.values(SRC))];
  return { analyze, duration, words, links, SRC };
})();
