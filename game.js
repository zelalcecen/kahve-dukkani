const ROUND_SECONDS = 90;
const BEST_KEY = "kahve-dukkani-best";
const MUTE_KEY = "kahve-dukkani-muted";

const INGREDIENTS = {
  kahve: { name: "Kahve", color: "#4a2c1a" },
  sut: { name: "Süt", color: "#f3e2c8" },
  vanilya: { name: "Vanilya", color: "#f0d56a" },
  karamel: { name: "Karamel", color: "#d4843c" },
  cikolata: { name: "Çikolata", color: "#6a3b2a" },
  findik: { name: "Fındık", color: "#c4894a" },
};

const KEYS = {
  1: "kahve",
  2: "sut",
  3: "vanilya",
  4: "karamel",
  5: "cikolata",
  6: "findik",
};

const DRINKS = [
  { id: "espresso", name: "Espresso", items: ["kahve"], difficulty: 1 },
  { id: "cift", name: "Çift Espresso", items: ["kahve", "kahve"], difficulty: 2 },
  { id: "sutlu", name: "Sütlü Kahve", items: ["kahve", "sut"], difficulty: 2 },
  { id: "van-esp", name: "Vanilyalı Espresso", items: ["kahve", "vanilya"], difficulty: 2 },
  { id: "ciko-sut", name: "Sıcak Çikolata", items: ["sut", "cikolata"], difficulty: 2 },
  { id: "latte", name: "Latte", items: ["kahve", "sut", "sut"], difficulty: 3 },
  { id: "vanilya", name: "Vanilyalı Latte", items: ["kahve", "sut", "vanilya"], difficulty: 3 },
  { id: "karamel", name: "Karamelli Latte", items: ["kahve", "sut", "karamel"], difficulty: 3 },
  { id: "mocha", name: "Mocha", items: ["kahve", "sut", "cikolata"], difficulty: 3 },
  { id: "findik", name: "Fındıklı Latte", items: ["kahve", "sut", "findik"], difficulty: 3 },
  { id: "macchiato", name: "Karamel Macchiato", items: ["kahve", "kahve", "sut", "karamel"], difficulty: 4 },
  { id: "findik-mocha", name: "Fındıklı Mocha", items: ["kahve", "sut", "cikolata", "findik"], difficulty: 4 },
];

const NAMES = [
  "Ayşe", "Mehmet", "Elif", "Can", "Zeynep", "Emre", "Deniz", "Selin",
  "Burak", "Defne", "Kerem", "Ece", "Mert", "Aslı", "Oğuz", "Pınar",
  "Hakan", "Cem", "Lara", "Bora", "Naz", "Cemre", "Yusuf", "Derya",
  "Kaan", "Sena", "Tarık", "Melis", "Arda", "Nehir",
];

const AVATAR_COLORS = ["#8d4b32", "#3f6b5a", "#7a4e79", "#3d5675", "#8a6232", "#6b3d3d"];

const RANKS = [
  { min: 0, title: "Çırak barista" },
  { min: 800, title: "Tezgah görevlisi" },
  { min: 1600, title: "Barista" },
  { min: 2800, title: "Usta barista" },
  { min: 4200, title: "Kafe şefi" },
];

const $ = (id) => document.getElementById(id);

const audio = {
  ctx: null,
  muted: false,
  ensure() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!this.ctx) this.ctx = new Ctx();
    if (this.ctx.state === "suspended") this.ctx.resume();
  },
  tone(freq, dur, type, gain) {
    if (this.muted || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, this.ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  },
  click() { this.tone(480, 0.04, "square", 0.03); },
  ok() {
    this.tone(620, 0.08, "triangle", 0.05);
    setTimeout(() => this.tone(880, 0.12, "sine", 0.04), 70);
  },
  bad() { this.tone(160, 0.18, "sawtooth", 0.025); },
  record() { this.tone(520, 0.12, "triangle", 0.05); },
};

let state = null;
let seq = 1;
let raf = 0;
let last = 0;
let shakeTimer = 0;

function loadNumber(key) {
  try {
    const n = Number(localStorage.getItem(key) || 0);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function save(key, value) {
  try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
}

function show(id) {
  for (const screen of ["menu", "play", "over"]) {
    $(screen).classList.toggle("is-hidden", screen !== id);
  }
}

function formatTime(seconds) {
  const t = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function rankFor(score) {
  let title = RANKS[0].title;
  for (const rank of RANKS) {
    if (score >= rank.min) title = rank.title;
  }
  return title;
}

function pickFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function pickDrink(elapsed, taken) {
  let maxDiff = 2;
  if (elapsed >= 20) maxDiff = 3;
  if (elapsed >= 45) maxDiff = 4;
  const pool = DRINKS.filter((drink) => drink.difficulty <= maxDiff);
  const fresh = pool.filter((drink) => !taken.has(drink.id));
  const source = fresh.length ? fresh : pool;
  const weights = source.map((drink) => 5 - drink.difficulty);
  let roll = Math.random() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < source.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return source[i];
  }
  return source[0];
}

function patienceFor(drink, elapsed) {
  const pressure = Math.min(elapsed, 70) / 10;
  const base = 24 - drink.difficulty * 1.35 - pressure;
  const jitter = 0.95 + Math.random() * 0.1;
  return Math.max(9, base * jitter);
}

function maxQueue(elapsed) {
  if (elapsed < 24) return 1;
  if (elapsed < 50) return 2;
  return 3;
}

function spawnGap(elapsed) {
  return Math.max(3.4, 6.4 - elapsed / 24);
}

function startGame() {
  audio.ensure();
  const best = loadNumber(BEST_KEY);
  state = {
    phase: "play",
    timeLeft: ROUND_SECONDS,
    elapsed: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    served: 0,
    missed: 0,
    wrong: 0,
    best,
    customers: [],
    selectedId: null,
    cup: [],
    spawnIn: 0.3,
    hint: "Siparişteki malzemeleri ekle, sonra servis et.",
    hintKind: "",
    hintUntil: 4,
    newestId: null,
  };
  show("play");
  spawnCustomer();
  state.spawnIn = spawnGap(0);
  renderCustomers();
  renderOrder();
  renderCup();
  paintHud();
  last = 0;
  if (!raf) raf = requestAnimationFrame(loop);
}

function loop(now) {
  if (!last) last = now;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state && state.phase === "play" && !document.hidden) update(dt);
  raf = requestAnimationFrame(loop);
}

function update(dt) {
  state.elapsed += dt;
  state.timeLeft -= dt;
  state.spawnIn -= dt;
  if (state.hintUntil > 0) {
    state.hintUntil -= dt;
    if (state.hintUntil <= 0) setHint("", "");
  }

  const leaving = [];
  for (const customer of state.customers) {
    customer.patience -= dt;
    if (customer.patience <= 0) leaving.push(customer);
  }
  for (const customer of leaving) loseCustomer(customer);

  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    paintHud();
    endGame();
    return;
  }

  if (state.customers.length < maxQueue(state.elapsed) && state.spawnIn <= 0) {
    spawnCustomer();
    state.spawnIn = spawnGap(state.elapsed);
  }

  paintHud();
}

function spawnCustomer() {
  const takenDrinks = new Set(state.customers.map((c) => c.drink.id));
  const takenNames = new Set(state.customers.map((c) => c.name));
  const drink = pickDrink(state.elapsed, takenDrinks);
  const names = NAMES.filter((name) => !takenNames.has(name));
  const name = pickFrom(names.length ? names : NAMES);
  const patience = patienceFor(drink, state.elapsed);
  const customer = {
    id: `c${seq}`,
    name,
    drink,
    patience,
    maxPatience: patience,
  };
  seq += 1;
  state.customers.push(customer);
  state.newestId = customer.id;
  if (!state.selectedId) state.selectedId = customer.id;
  renderCustomers();
  renderOrder();
  renderCup();
}

function loseCustomer(customer) {
  state.customers = state.customers.filter((c) => c.id !== customer.id);
  state.missed += 1;
  state.combo = 0;
  state.score = Math.max(0, state.score - 40);
  if (state.selectedId === customer.id) {
    state.selectedId = state.customers[0] ? state.customers[0].id : null;
    state.cup = [];
    renderCup();
  }
  setHint(`${customer.name} bekleyemedi.`, "bad");
  audio.bad();
  renderCustomers();
  renderOrder();
  if (state.customers.length === 0) state.spawnIn = Math.min(state.spawnIn, 0.45);
}

function selectedCustomer() {
  return state.customers.find((c) => c.id === state.selectedId) || null;
}

function addIngredient(id) {
  if (!state || state.phase !== "play") return;
  if (!selectedCustomer()) {
    setHint("Henüz servis edilecek müşteri yok.", "");
    return;
  }
  if (state.cup.length >= 5) {
    setHint("Bardak dolu. Fazlayı çıkar ya da temizle.", "bad");
    return;
  }
  state.cup.push(id);
  audio.click();
  renderCup();
  renderOrder();
}

function removeAt(index) {
  if (!state || state.phase !== "play") return;
  state.cup.splice(index, 1);
  renderCup();
  renderOrder();
}

function clearCup() {
  if (!state || state.phase !== "play") return;
  state.cup = [];
  renderCup();
  renderOrder();
}

function sameRecipe(cup, items) {
  if (cup.length !== items.length) return false;
  const a = [...cup].sort();
  const b = [...items].sort();
  return a.every((item, i) => item === b[i]);
}

function serve() {
  if (!state || state.phase !== "play") return;
  const customer = selectedCustomer();
  if (!customer) {
    setHint("Henüz servis edilecek müşteri yok.", "");
    return;
  }
  if (state.cup.length === 0) {
    setHint("Bardak boş.", "bad");
    return;
  }
  if (!sameRecipe(state.cup, customer.drink.items)) {
    state.wrong += 1;
    state.combo = 0;
    state.score = Math.max(0, state.score - 30);
    state.cup = [];
    setHint("Yanlış bardak. Kombo bozuldu.", "bad");
    audio.bad();
    flash(false);
    renderCup();
    renderOrder();
    paintHud();
    return;
  }

  const ratio = customer.patience / customer.maxPatience;
  const base = 70 + customer.drink.items.length * 45;
  const speed = Math.round(ratio * 110);
  state.combo += 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  const comboBonus = (state.combo - 1) * 25;
  const points = base + speed + comboBonus;
  state.score += points;
  state.served += 1;
  const fast = ratio >= 0.62;
  const label = fast ? "Hızlı servis" : "Afiyet olsun";
  setHint(`${label}. +${points}`, "good", 1.4);
  audio.ok();
  flash(true);

  state.customers = state.customers.filter((c) => c.id !== customer.id);
  state.cup = [];
  state.selectedId = state.customers[0] ? state.customers[0].id : null;
  if (state.customers.length === 0) state.spawnIn = Math.min(state.spawnIn, 0.55);
  renderCustomers();
  renderCup();
  renderOrder();
  paintHud();
}

function setHint(text, kind, seconds = 1.3) {
  state.hint = text;
  state.hintKind = kind;
  state.hintUntil = text ? seconds : 0;
  const hint = $("hint");
  hint.textContent = text;
  hint.className = `hint${kind ? ` ${kind}` : ""}`;
}

function flash(good) {
  const stage = document.querySelector(".stage");
  stage.classList.remove("shake");
  if (!good) {
    void stage.offsetWidth;
    stage.classList.add("shake");
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => stage.classList.remove("shake"), 300);
  }
}

function renderCustomers() {
  const root = $("customers");
  root.innerHTML = "";
  if (state.customers.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Kapı açılıyor, müşteri yaklaşıyor.";
    root.appendChild(empty);
  }
  for (const customer of state.customers) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "customer";
    if (customer.id === state.selectedId) button.classList.add("is-selected");
    if (customer.id === state.newestId) button.classList.add("is-new");
    const ratio = Math.max(0, customer.patience / customer.maxPatience);
    button.innerHTML = `
      <div class="customer-top">
        <span class="avatar">${customer.name.charAt(0).toLocaleUpperCase("tr")}</span>
        <span class="who">
          <strong></strong>
          <em></em>
        </span>
      </div>
      <div class="bar" aria-hidden="true"><span></span></div>
    `;
    button.querySelector("strong").textContent = customer.name;
    button.querySelector("em").textContent = customer.drink.name;
    const color = AVATAR_COLORS[customer.name.length % AVATAR_COLORS.length];
    button.querySelector(".avatar").style.background = color;
    const bar = button.querySelector(".bar span");
    bar.style.width = `${ratio * 100}%`;
    bar.style.background = barColor(ratio);
    button.addEventListener("click", (event) => {
      state.selectedId = customer.id;
      state.cup = [];
      renderCustomers();
      renderCup();
      renderOrder();
      if (event.detail) button.blur();
    });
    root.appendChild(button);
  }
  state.newestId = null;
  $("queue-count").textContent = `${state.customers.length}/${maxQueue(state.elapsed)}`;
}

function barColor(ratio) {
  if (ratio > 0.5) return "var(--good)";
  if (ratio > 0.25) return "var(--amber)";
  return "var(--bad)";
}

function paintHud() {
  $("time-text").textContent = formatTime(state.timeLeft);
  $("time-text").classList.toggle("urgent", state.timeLeft <= 15);
  $("score-text").textContent = String(state.score);
  $("combo-text").textContent = `x${state.combo}`;
  $("combo-text").classList.toggle("hot", state.combo >= 3);
  $("served-text").textContent = String(state.served);
  $("queue-count").textContent = `${state.customers.length}/${maxQueue(state.elapsed)}`;

  const cards = $("customers").querySelectorAll(".customer");
  cards.forEach((card, index) => {
    const customer = state.customers[index];
    if (!customer) return;
    const ratio = Math.max(0, customer.patience / customer.maxPatience);
    const bar = card.querySelector(".bar span");
    bar.style.width = `${ratio * 100}%`;
    bar.style.background = barColor(ratio);
  });
}

function chip(id, className) {
  const node = document.createElement(className === "cup" ? "button" : "span");
  if (className === "cup") node.type = "button";
  node.className = "chip";
  const swatch = document.createElement("span");
  swatch.className = "swatch";
  swatch.style.background = INGREDIENTS[id].color;
  node.append(swatch, document.createTextNode(INGREDIENTS[id].name));
  return node;
}

function renderOrder() {
  const customer = state ? selectedCustomer() : null;
  const name = $("order-name");
  const who = $("order-who");
  const chips = $("order-chips");
  chips.innerHTML = "";
  document.querySelectorAll(".ing").forEach((button) => button.classList.remove("needed"));
  if (!customer) {
    who.textContent = "Sipariş";
    name.textContent = "Müşteri bekleniyor";
    return;
  }
  who.textContent = customer.name;
  name.textContent = customer.drink.name;
  const have = [...state.cup];
  const still = [];
  for (const item of customer.drink.items) {
    const node = chip(item);
    const index = have.indexOf(item);
    if (index >= 0) {
      have.splice(index, 1);
      node.classList.add("done");
    } else {
      node.classList.add("need");
      still.push(item);
    }
    chips.appendChild(node);
  }
  for (const item of still) {
    const button = document.querySelector(`.ing[data-ing="${item}"]`);
    if (button) button.classList.add("needed");
  }
}

function renderCup() {
  const chips = $("cup-chips");
  const liquid = $("liquid");
  chips.innerHTML = "";
  liquid.innerHTML = "";
  if (!state || state.cup.length === 0) {
    const empty = document.createElement("span");
    empty.className = "empty";
    empty.textContent = "Boş bardak";
    chips.appendChild(empty);
    return;
  }
  const customer = selectedCustomer();
  const need = customer ? [...customer.drink.items] : [];
  state.cup.forEach((item, index) => {
    const node = chip(item, "cup");
    node.classList.add("chip-btn");
    const at = need.indexOf(item);
    if (at >= 0) need.splice(at, 1);
    else node.classList.add("extra");
    node.addEventListener("click", () => removeAt(index));
    chips.appendChild(node);
  });

  const height = 96 / state.cup.length;
  state.cup.forEach((item, index) => {
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", "48");
    rect.setAttribute("y", String(144 - (index + 1) * height));
    rect.setAttribute("width", "70");
    rect.setAttribute("height", String(height + 0.6));
    rect.setAttribute("fill", INGREDIENTS[item].color);
    liquid.appendChild(rect);
  });
}

function endGame() {
  state.phase = "over";
  const record = state.score > state.best;
  if (record) {
    state.best = state.score;
    save(BEST_KEY, state.best);
    audio.record();
  }
  const attempts = state.served + state.wrong + state.missed;
  const accuracy = attempts ? Math.round((state.served / attempts) * 100) : 0;
  $("over-kicker").textContent = record ? "Yeni rekor" : "Vardiya bitti";
  $("over-rank").textContent = rankFor(state.score);
  $("over-score").textContent = String(state.score);
  $("over-served").textContent = String(state.served);
  $("over-missed").textContent = String(state.missed);
  $("over-wrong").textContent = String(state.wrong);
  $("over-accuracy").textContent = `${accuracy}%`;
  $("over-combo").textContent = `x${state.bestCombo}`;
  $("over-best").textContent = String(state.best);
  $("menu-best").textContent = String(state.best);
  show("over");
}

function cycleCustomer(step) {
  if (!state || state.customers.length === 0) return;
  const index = state.customers.findIndex((c) => c.id === state.selectedId);
  const next = (index + step + state.customers.length) % state.customers.length;
  state.selectedId = state.customers[next].id;
  state.cup = [];
  renderCustomers();
  renderCup();
  renderOrder();
}

function toggleMute() {
  audio.muted = !audio.muted;
  save(MUTE_KEY, audio.muted ? 1 : 0);
  const button = $("btn-mute");
  button.textContent = audio.muted ? "Ses kapalı" : "Ses açık";
  button.setAttribute("aria-pressed", audio.muted ? "true" : "false");
  if (!audio.muted) {
    audio.ensure();
    audio.click();
  }
}

function onKey(event) {
  if (!state || state.phase !== "play") {
    const onButton = event.target.closest && event.target.closest("button");
    if (event.key === "Enter" && !event.repeat && !onButton) {
      const overOpen = !$("over").classList.contains("is-hidden");
      const menuOpen = !$("menu").classList.contains("is-hidden");
      if (menuOpen || overOpen) startGame();
    }
    return;
  }
  if (event.repeat) return;
  if (KEYS[event.key]) {
    event.preventDefault();
    addIngredient(KEYS[event.key]);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    serve();
  } else if (event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    clearCup();
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    cycleCustomer(1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    cycleCustomer(-1);
  }
}

function boot() {
  audio.muted = loadNumber(MUTE_KEY) === 1;
  const mute = $("btn-mute");
  mute.textContent = audio.muted ? "Ses kapalı" : "Ses açık";
  mute.setAttribute("aria-pressed", audio.muted ? "true" : "false");
  $("menu-best").textContent = String(loadNumber(BEST_KEY));

  $("btn-start").addEventListener("click", startGame);
  $("btn-again").addEventListener("click", startGame);
  $("btn-menu").addEventListener("click", () => show("menu"));
  $("btn-serve").addEventListener("click", serve);
  $("btn-clear").addEventListener("click", clearCup);
  $("btn-mute").addEventListener("click", toggleMute);
  document.querySelectorAll(".ing").forEach((button) => {
    button.addEventListener("click", (event) => {
      addIngredient(button.dataset.ing);
      if (event.detail) button.blur();
    });
  });
  document.addEventListener("keydown", onKey);
  show("menu");
}

boot();
