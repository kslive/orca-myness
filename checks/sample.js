// Entirely synthetic data for offline rendering. No host or stream is contacted.
(() => {
  const mock = {
    calls: [],
    ev: {},
    prefs: {},
    lang: "auto",
    session: 0,
    opened: 0,
    streams: 0,
    peak: 0,
    frames: 0,
    bytes: 0,
    quality: 1,
    t0: 0,
    stash: {},
    active: true,
  };
  window.test = mock;
  const data = [
    ["Orbit", 1, 1, true],
    ["Prism", 4, 0, true],
    ["Simulator", 3, 3],
    ["Studio", 0, 2],
    ["Pulse", 5, 1],
    ["Daylight", 0, 0],
    ["Notes", 0, 0],
    ["Field", 0, 0],
    ["Breeze", 2, 0],
    ["Console", 3, 0],
    ["Quartz", 4, 0],
    ["Tempo", 5, 0],
    ["Finder", 6, 1],
    ["Sandbox", 7, 0],
    ["Air", 2, 0],
    ["Slate", 4, 0],
    ["Quartz Preview", 3, 0],
    ["Pages", 0, 0],
    ["Rose", 6, 0],
    ["Sky", 0, 0],
  ];
  const list = [
    ["Iris", "book"],
    ["Atlas", "mini"],
    ["Nova", "book"],
  ].map(([name, kind], i) => ({ id: "h" + String(i + 1).repeat(20), name, kind, nearby: true }));
  const colors = [
    ["#8138e3", "#493ad5"],
    ["#ff9970", "#c82561"],
    ["#61e4fe", "#0753dc"],
    ["#2a303f", "#101014"],
    ["#ff85b4", "#e90f5d"],
    ["#ffdf51", "#ff8946"],
    ["#fafafa", "#ccc"],
    ["#58ebc6", "#109772"],
    ["#64a4ff", "#374edf"],
    ["#344158", "#0c0e18"],
  ];
  function art(i) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    const color = colors[i % colors.length];
    let grad = g.createLinearGradient(24, 0, 85, 124);
    grad.addColorStop(0, color[0]);
    grad.addColorStop(1, color[1]);
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(2, 2, 124, 124, 30);
    g.fill();
    g.clip();
    g.lineWidth = 4;
    g.strokeStyle = "#ffffff55";
    g.stroke();
    g.lineWidth = 7;
    g.strokeStyle = "#fff";
    g.fillStyle = "#fff";
    g.lineCap = "round";
    g.lineJoin = "round";
    function circle(x, y, r, fill = false, a = 0, b = Math.PI * 2) {
      g.beginPath();
      g.arc(x, y, r, a, b);
      fill ? g.fill() : g.stroke();
    }
    function rect(x, y, w, h, r) {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    }
    switch (i % 10) {
      case 0:
        g.lineWidth = 8;
        circle(64, 64, 32, false, -0.52, Math.PI * 1.52);
        circle(82, 37, 8, true);
        g.strokeStyle = "#f1ecff";
        g.lineWidth = 4;
        g.beginPath();
        g.ellipse(64, 64, 53, 14, -0.457, 0, Math.PI * 2);
        g.stroke();
        break;
      case 1:
        g.lineWidth = 9;
        for (let n = 0; n < 3; n++) {
          g.globalAlpha = 1 - n * 0.18;
          g.beginPath();
          g.moveTo(20 + n * 20, 94);
          g.lineTo(48 + n * 18, 35);
          g.lineTo(73 + n * 17, 94);
          g.stroke();
        }
        break;
      case 2:
        g.fillStyle = "#fffc";
        rect(20, 25, 61, 72, 8);
        g.fillStyle = "#1586f8";
        rect(25, 31, 51, 60, 5);
        g.fillStyle = "#fff";
        rect(51, 41, 57, 65, 9);
        g.fillStyle = "#0a45bb";
        rect(56, 46, 47, 55, 5);
        g.fillStyle = "#8edfff";
        g.beginPath();
        g.moveTo(56, 93);
        g.bezierCurveTo(66, 55, 92, 95, 103, 61);
        g.lineTo(103, 99);
        g.lineTo(56, 101);
        g.fill();
        break;
      case 3:
        g.lineWidth = 11;
        g.strokeStyle = "#9cffdf";
        g.beginPath();
        g.moveTo(30, 81);
        g.quadraticCurveTo(70, 86, 74, 25);
        g.moveTo(59, 97);
        g.quadraticCurveTo(70, 51, 99, 51);
        g.stroke();
        break;
      case 4:
        for (let n = 0; n < 7; n++) {
          const h = [7, 18, 25, 36, 19, 24, 10][n];
          rect(24 + n * 12, 64 - h, 8, h * 2, 4);
        }
        break;
      case 5:
        circle(64, 64, 22, true);
        for (let n = 0; n < 9; n++) {
          let r = (n * 2 * Math.PI) / 9;
          circle(64 + 38 * Math.cos(r), 64 + 38 * Math.sin(r), 5, true);
        }
        break;
      case 6:
        g.fillStyle = "#ffbf3d";
        rect(0, 0, 128, 35, 0);
        g.fillStyle = "#909bab";
        for (let n = 0; n < 4; n++) rect(16, 54 + 15 * n, 95, 4, 2);
        break;
      case 7:
        g.lineWidth = 8;
        g.beginPath();
        g.moveTo(21, 80);
        g.lineTo(55, 43);
        g.lineTo(82, 76);
        g.lineTo(96, 61);
        g.stroke();
        circle(85, 33, 8, true);
        break;
      case 8:
        g.font = "bold 80px sans-serif";
        g.textAlign = "center";
        g.fillText("B", 64, 94);
        break;
      case 9:
        g.beginPath();
        g.moveTo(23, 43);
        g.lineTo(45, 64);
        g.lineTo(23, 85);
        g.moveTo(58, 85);
        g.lineTo(91, 85);
        g.stroke();
        break;
    }
    return c.toDataURL("image/png").split(",")[1];
  }
  const icons = data.map((_, i) => art(i));
  const catalog = data.map(([name, group, count, fav], i) => ({
    name,
    id: "local.sample.App" + i,
    group,
    count,
    favorite: !!fav,
    active: count > 0,
    recent: i < 3 ? i : null,
    icon: String(i + 1).padStart(16, "0"),
    canQuit: true,
    simulator: i === 2,
  }));
  catalog[2].id = "com.apple.iphonesimulator";
  list.push({ id: "local", name: "This Mac", kind: "book", nearby: true });
  mock.catalog = catalog;
  mock.hosts = list;
  const windows = (app) =>
    Array.from({ length: Math.max(1, app.count) }, (_, i) => ({
      id:
        "w" +
        ((app.simulator ? 2 : Number(app.id.replace(/\D/g, ""))) * 10 + i)
          .toString()
          .padStart(32, "0"),
      title: app.simulator
        ? ["iPhone 17 Pro · iOS 26.2", "iPad Pro 11″ · iPadOS 26.2", "iPhone Air · iOS 26.1"][i]
        : app.name + " " + (i + 1),
      visible: true,
      width: app.simulator ? 393 : 1160,
      height: app.simulator ? 852 : 800,
    }));
  const sample = document.createElement("canvas");
  function picture(sim) {
    const w = (sample.width = sim ? 786 : 1840),
      h = (sample.height = sim ? 1704 : 1080);
    let c = sample.getContext("2d");
    c.scale(2, 2);
    const W = w / 2,
      H = h / 2;
    c.fillStyle = "#11131c";
    c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#262561");
    g.addColorStop(0.4, "#5b64cf");
    g.addColorStop(0.8, "#a4a8f6");
    g.addColorStop(1, "#e78e8e");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 42; i++) {
      c.strokeStyle = "rgba(215,240,255," + (0.15 + i / 110) + ")";
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-20, H * 0.35 + i * 2);
      c.bezierCurveTo(W * 0.4, H * 0.8 - i, W * 0.55, H * 0.36 + i * 3, W + 15, H * 0.48 - i * 5);
      c.stroke();
    }
    c.textAlign = "center";
    c.fillStyle = "#fff";
    c.font = "600 18px sans-serif";
    c.fillText("MONDAY, APRIL 12", W / 2, 120);
    c.font = "500 76px sans-serif";
    c.fillText("09:41", W / 2, 203);
    if (sim) {
      c.fillStyle = "#080809";
      c.beginPath();
      c.roundRect(135, 12, 123, 33, 29);
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.roundRect(136, H - 14, 121, 5, 4);
      c.fill();
    }
    return sample.toDataURL("image/jpeg", 0.9).split(",")[1];
  }
  const pics = [picture(false), picture(true)];
  let cur = 0;
  const settings = {
    get: async (k) => mock.lang,
    set: async (k, v) => {
      mock.lang = v;
    },
    onDidChange: (fn) => {},
  };
  const storage = {
    get: async (k) => mock.prefs[k],
    set: async (k, v) => {
      mock.prefs[k] = v;
    },
  };
  const bind = (event, fn) => {
    mock.ev[event] = fn;
  };
  const request = async (op, arg = {}, options = {}) => {
    mock.calls.push([op, arg]);
    let out;
    const okay = (data) => ({ ok: true, data });
    const app = catalog.find((a) => a.id === arg?.app);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (op.startsWith("library.") && mock.lag) await wait(mock.lag);
    if (mock.error && op === mock.error[0]) return { ok: false, error: mock.error[1] };
    if (op === "library.hosts") return okay({ hosts: list });
    if (op === "library.live")
      return okay({
        macs: list.map((m, i) => ({
          host: m.id,
          active: catalog.filter((a) => a.active).map((a) => [a.id, a.count]),
          devices:
            mock.devices?.[i] ??
            (i === 0
              ? windows(catalog[2]).map((w, j) => ({
                  ...w,
                  title: w.title.split(" · ")[0],
                  app: catalog[2].id,
                  width: j === 1 ? 834 : 393,
                  height: j === 1 ? 1194 : 852,
                }))
              : []),
        })),
      });
    if (op === "library.catalog") return okay({ apps: catalog, control: true });
    if (op === "library.icons")
      return okay({
        icons: Object.fromEntries(arg.keys.map((key) => [key, icons[Number(key) - 1]])),
      });
    if (op === "library.launch") {
      app.active = true;
      app.count = app.count || 1;
      return okay({ windows: windows(app), simulator: app.simulator });
    }
    if (op === "library.windows") return okay({ windows: windows(app), simulator: app.simulator });
    if (op === "library.close" || op === "library.quit") {
      if (app) {
        app.active = false;
        app.count = 0;
      }
      return okay({ requested: true });
    }
    if (op === "screen.open") {
      cur = Number(arg.window?.slice(1)) >= 20 && Number(arg.window?.slice(1)) < 30 ? 1 : 0;
      mock.session++;
      mock.peak = Math.max(mock.peak, ++mock.streams);
      mock.frames = 0;
      mock.bytes = 0;
      mock.t0 = performance.now();
      return { session: "mock" + mock.session };
    }
    if (op === "screen.close") {
      mock.streams--;
      return { closed: true };
    }
    if (op === "screen.read") {
      await wait(19 + (Math.sin(mock.frames / 10) + 1) * 8);
      mock.frames++;
      mock.bytes += 26000 + 18000 * Math.sin(mock.frames * 0.14);
      return {
        session: "mock" + mock.session,
        quality: arg.quality,
        codec: "jpeg",
        level: { light: 0, detail: 2 }[arg.quality] ?? 1,
        notices: 0,
        width: cur ? 786 : 1840,
        height: cur ? 1704 : 1080,
        status: "stream",
        simulator: !!cur,
        shelved: false,
        control: true,
        received: mock.frames,
        bytes: mock.bytes,
        skipped: 0,
        captureFps: 45,
        rtt: 14,
        frames: [[3, mock.frames * 111111, pics[cur]]],
        ...mock.overrides,
      };
    }
    if (op === "screen.expand") return { shown: false };
    throw Error(op);
  };
  window.orca = { locale: "ru", storage, settings, plugin: { request, on: bind } };
})();
