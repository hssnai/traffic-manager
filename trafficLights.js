const TrafficLights = (() => {
  const SIGNALS = ['s1', 's2', 's3', 's4'];
  const INIT_PHASES = { s1: 'g', s2: 'r', s3: 'a', s4: 'g' };
  const INIT_LABELS = { s1: 'FLOW OK', s2: 'EMERGENCY', s3: 'CAUTION', s4: 'FLOW OK' };

  let phase   = 0;
  let cycleTimer = null;
  let overridden = false;

  function applyPhases(map) {
    SIGNALS.forEach(s => {
      const p = map[s];
      ['r', 'a', 'g'].forEach(px => {
        const el = document.getElementById(`${s}-${px}`);
        if (!el) return;
        el.className = `sl${px === p ? ' sl-' + px : ''}`;
      });
      const st = document.getElementById(`${s}-st`);
      if (st) st.textContent = p === 'g' ? 'FLOW OK' : p === 'a' ? 'CAUTION' : 'STOPPED';
    });
  }

  const CYCLE = [
    { s1: 'g', s2: 'r', s3: 'r', s4: 'g' },
    { s1: 'a', s2: 'r', s3: 'g', s4: 'a' },
    { s1: 'r', s2: 'g', s3: 'a', s4: 'r' },
    { s1: 'r', s2: 'a', s3: 'r', s4: 'g' },
  ];

  function startCycle() {
    if (cycleTimer) return;
    cycleTimer = setInterval(() => {
      if (overridden) return;
      phase = (phase + 1) % CYCLE.length;
      applyPhases(CYCLE[phase]);
    }, 7000);
  }

  function overrideGreen() {
    overridden = true;
    const allGreen = { s1: 'g', s2: 'g', s3: 'g', s4: 'g' };
    applyPhases(allGreen);
    SIGNALS.forEach(s => {
      const st = document.getElementById(`${s}-st`);
      if (st) st.textContent = 'OVERRIDE';
    });
  }

  function restoreNormal() {
    overridden = false;
    applyPhases(CYCLE[phase]);
  }

  applyPhases(INIT_PHASES);
  SIGNALS.forEach(s => {
    const st = document.getElementById(`${s}-st`);
    if (st) st.textContent = INIT_LABELS[s];
  });

  startCycle();

  return { overrideGreen, restoreNormal };
})();
