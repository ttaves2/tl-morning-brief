// A bounded arithmetic model, not an SDK's retry implementation. All inputs are milliseconds.
window.RetryTools = (() => {
  function integer(value, name, min, max) {
    if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value).trim()))
      throw Error(`${name} must be a whole number.`);
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min || n > max) throw Error(`${name} must be between ${min} and ${max}.`);
    return n;
  }
  function plan(input) {
    const retries = integer(input.retries, 'Retries', 0, 20);
    const base = integer(input.base, 'Initial delay', 1, 86400000);
    const cap = integer(input.cap, 'Delay cap', 1, 86400000);
    const timeout = integer(input.timeout, 'Attempt timeout', 1, 86400000);
    const budget = integer(input.budget, 'Total budget', 1, 604800000);
    if (!['fixed', 'exponential'].includes(input.strategy)) throw Error('Choose fixed or exponential delay.');
    if (!['none', 'full'].includes(input.jitter)) throw Error('Choose no jitter or full jitter.');
    let waitMin = 0, waitMax = 0, delay = Math.min(base, cap);
    const rows = [];
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      const max = attempt === 1 ? 0 : delay;
      const min = input.jitter === 'full' ? 0 : max;
      waitMin += min; waitMax += max;
      const finishMin = attempt * timeout + waitMin, finishMax = attempt * timeout + waitMax;
      rows.push({ attempt, delayMin: min, delayMax: max, finishMin, finishMax, fits: finishMax <= budget });
      if (attempt > 1 && input.strategy === 'exponential') delay = Math.min(cap, delay * 2);
    }
    return { retries, attempts: retries + 1, base, cap, timeout, budget, strategy: input.strategy, jitter: input.jitter,
      rows, waitMin, waitMax, finishMin: rows.at(-1).finishMin, finishMax: rows.at(-1).finishMax,
      fitCount: rows.filter(row => row.fits).length };
  }
  return { plan };
})();
