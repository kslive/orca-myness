import { androidEmulator, isSimulator, localHost, type Quality, type RemoteWindow } from "../protocol.ts";
const words = {
  thisMac: ["Этот Mac", "This Mac"],
  activeSims: ["Открытые симуляторы", "Running simulators"],
  noLive: ["Нет открытых окон", "No open windows"],
  simGone: [
    "Симулятор закрыт. После запуска его окно снова появится в списке.",
    "This simulator is closed. It will reappear when it’s running.",
  ],
  localRights: [
    "На основном Маке открой «Конфиденциальность и безопасность». Разреши Myness запись экрана и универсальный доступ.",
    "On the main Mac, open Privacy & Security. Allow screen recording and Accessibility for Myness.",
  ],
  localPaused: ["Этот Mac пока недоступен", "This Mac is unavailable"],
  localOffline: [
    "Разблокируй основной Mac и проверь, что в Myness включён «Этот Mac в Orca».",
    "Unlock your main Mac and make sure “This Mac in Orca” is enabled in Myness.",
  ],
  staged: ["Свёрнуто", "Hidden"],
  restoring: ["Возвращаю окно…", "Restoring window…"],
  localAndroid: [
    "Проверь, что на основном Маке открыта Myness 2.2.4 или новее. Если окно эмулятора скрыто, разверни его и повтори.",
    "Check that Myness 2.2.4 or later is open on your main Mac. If the emulator is hidden, bring it forward and try again.",
  ],
  remoteAndroid: [
    "На выбранном Маке разверни окно эмулятора и проверь версию Myness Bridge. Для Android нужна версия 2.2.4 или новее.",
    "Bring the emulator forward on the selected Mac and check Myness Bridge. Android requires version 2.2.4 or later.",
  ],
  localLink: ["До Myness", "Myness RTT"],
  localExplain: [
    "Отклик Orca учитывает путь от этого устройства до Мака. Отклик Myness измеряется внутри Мака. На неподвижном экране кадров меньше.",
    "Orca response includes the trip from this device to the Mac. Myness RTT measures the connection inside the Mac. Still images need fewer frames.",
  ],
  anotherDevice: ["Другой симулятор", "Switch simulator"],
  online: ["в сети", "online"],
  connected: ["Подключено", "Connected"],
  connecting: ["Подключение…", "Connecting…"],
  searching: ["Ищем Маки…", "Looking for Macs…"],
  refresh: ["Обновить", "Refresh"],
  retry: ["Повторить", "Try again"],
  settings: ["Настройки", "Settings"],
  language: ["Язык", "Language"],
  system: ["Как в Orca", "Use Orca"],
  appearance: ["Вид", "Appearance"],
  animation: ["Анимации", "Animations"],
  reduce: ["Учитываются настройки движения системы", "Follows system motion preferences"],
  quality: ["Качество видео", "Video quality"],
  auto: ["Авто", "Auto"],
  light: ["Легко", "Light"],
  balance: ["Баланс", "Balanced"],
  detail: ["Чётко", "Sharp"],
  autoHint: ["Подстраивать качество под задержку и нагрузку", "Adapt to latency and decoder load"],
  lightHint: ["Экономить трафик на медленной сети", "Use less data on slow connections"],
  balanceHint: ["Для повседневной работы", "For everyday use"],
  detailHint: ["Больше деталей для мелкого текста", "See more detail in small text"],
  desktop: ["Рабочий стол", "Desktop"],
  desktopNote: ["Весь экран", "Full display"],
  sims: ["Симуляторы", "Simulators"],
  simNote: ["Устройства iOS и Android", "iOS and Android devices"],
  devices: ["Устройства", "Devices"],
  apps: ["Приложения", "Applications"],
  machine: ["Mac", "Mac"],
  all: ["Все", "All"],
  running: ["Открытые", "Running"],
  favorites: ["Избранное", "Favorites"],
  recent: ["Недавние", "Recent"],
  category: ["Категории", "Categories"],
  cat0: ["Работа", "Work"],
  cat1: ["Связь", "Communication"],
  cat2: ["Браузеры", "Browsers"],
  cat3: ["Разработка", "Development"],
  cat4: ["Дизайн", "Design"],
  cat5: ["Медиа", "Media"],
  cat6: ["Утилиты", "Utilities"],
  cat7: ["Другое", "Other"],
  grid: ["Сетка", "Grid"],
  list: ["Список", "List"],
  search: ["Поиск приложений", "Search apps"],
  clear: ["Очистить", "Clear"],
  searchResults: ["Результаты", "Results"],
  noResults: ["Ничего не найдено", "No matches"],
  trySearch: ["Проверь название или сбрось фильтры.", "Try a different name or clear the filters."],
  noPinned: ["Нет избранных приложений", "No favorites yet"],
  pinTip: [
    "Нажми «…» рядом с приложением, чтобы добавить его сюда.",
    "Use the app’s … menu to add a favorite.",
  ],
  noneOpen: ["Нет открытых приложений", "No apps are running"],
  noRecent: ["Здесь появятся последние приложения", "Recently used apps will appear here"],
  showAll: ["Все приложения", "All apps"],
  open: ["Открыть", "Open"],
  launch: ["Запустить", "Launch"],
  opening: ["Открываем окно…", "Opening window…"],
  launching: ["Запускаем…", "Launching…"],
  windows: ["Выбрать окно", "Choose a window"],
  chooseSim: ["Выбрать симулятор", "Choose a simulator"],
  select: ["Выбрать", "Choose"],
  pin: ["Добавить в избранное", "Add to favorites"],
  unpin: ["Убрать из избранного", "Remove from favorites"],
  unavailable: ["Недоступно", "Unavailable"],
  inactive: ["В фоне", "In background"],
  quit: ["Завершить приложение", "Quit app"],
  closeWindow: ["Закрыть окно", "Close window"],
  quitTitle: ["Завершить {app}?", "Quit {app}?"],
  quitMessage: [
    "На {mac} закроются все окна приложения. Может появиться запрос на сохранение.",
    "All windows of this app on {mac} will close. A save dialog may appear.",
  ],
  quitSim: [
    "Будут затронуты все открытые устройства Simulator на {mac}.",
    "This affects every Simulator device open on {mac}.",
  ],
  closeTitle: ["Закрыть окно на {mac}?", "Close this window on {mac}?"],
  closeMessage: [
    "Окно закроется и на удалённом Маке. Остальные окна останутся открыты.",
    "This closes the window on the remote Mac. Other windows stay open.",
  ],
  closeSim: [
    "Устройство может выключиться. Несохранённые данные в тестовой сессии могут пропасть.",
    "This may shut down the device and discard unsaved test state.",
  ],
  sent: ["Запрос отправлен", "Request sent"],
  cancel: ["Отмена", "Cancel"],
  done: ["Готово", "Done"],
  close: ["Закрыть", "Close"],
  back: ["Назад", "Back"],
  more: ["Действия", "Actions"],
  untitled: ["Окно без названия", "Untitled window"],
  noWindow: [
    "У приложения нет доступных окон. Попробуй ещё раз или открой рабочий стол.",
    "No available windows. Try again or open the desktop.",
  ],
  noSimulator: [
    "Когда на Маке откроется симулятор, он появится здесь.",
    "Simulator windows appear here while they’re running.",
  ],
  disconnect: ["Отключиться", "Disconnect"],
  expand: ["На весь экран", "Full screen"],
  expanded: ["Открыто на весь экран", "Playing full screen"],
  returnTip: [
    "Нажми Esc в полноэкранном окне, чтобы вернуться.",
    "Press Esc in the full-screen window to return.",
  ],
  expandError: [
    "Полноэкранный режим недоступен. Проверь версию Myness.",
    "Full screen is unavailable. Check your Myness version.",
  ],
  controls: ["Управление", "Controls"],
  keyboard: ["Клавиатура", "Keyboard"],
  secondary: ["Правый клик", "Right click"],
  type: ["Ввод текста", "Text input"],
  erase: ["Удалить символ", "Backspace"],
  enter: ["Ввод", "Return"],
  fit: ["Вписать в окно", "Fit to window"],
  less: ["Уменьшить", "Zoom out"],
  moreZoom: ["Увеличить", "Zoom in"],
  touchMode: ["Управлять симулятором", "Control Simulator"],
  panMode: ["Двигать и увеличивать видео", "Pan and zoom video"],
  touch: ["Касания", "Touch"],
  zoom: ["Масштаб", "Zoom"],
  gestureHint: [
    "Касайся экрана, свайпай и своди пальцы в Simulator. Чтобы приблизить само видео, выбери «Масштаб».",
    "Tap, swipe, pinch and rotate inside Simulator. To magnify the video itself, switch to Zoom.",
  ],
  panHint: [
    "Разведи пальцы, чтобы приблизить видео. Перетаскивай его одним пальцем.",
    "Pinch to zoom the video. Drag with one finger to move it.",
  ],
  home: ["Домой", "Home"],
  rotateLeft: ["Повернуть влево", "Rotate left"],
  rotateRight: ["Повернуть вправо", "Rotate right"],
  remote: ["На удалённом Маке", "On remote Mac"],
  shortcuts: ["Быстрые команды", "Shortcuts"],
  show: ["Показать окно", "Bring to front"],
  hidden: ["Окно скрыто", "Window is hidden"],
  sleeping: ["Разверни окно для продолжения.", "Bring the window forward to resume."],
  observer: ["Только просмотр", "View only"],
  metrics: ["Статистика", "Stream stats"],
  telemetry: ["Качество связи", "Stream health"],
  stream: ["Трансляция", "Stream"],
  network: ["До Bridge", "Bridge RTT"],
  response: ["Отклик Orca", "Orca response"],
  time: ["Длительность", "Duration"],
  display: ["На экране", "Displayed"],
  speed: ["Видеопоток", "Video bitrate"],
  resolution: ["Разрешение", "Resolution"],
  dropped: ["Пропущено", "Skipped"],
  received: ["Получено кадров", "Frames received"],
  traffic: ["Объём видео", "Video data"],
  queue: ["В очереди", "Queued"],
  source: ["Лимит источника", "Source limit"],
  codec: ["Кодек", "Codec"],
  ms: ["мс", "ms"],
  fps: ["кадр/с", "fps"],
  mbps: ["Мбит/с", "Mb/s"],
  mb: ["МБ", "MB"],
  chart: ["Последние 45 секунд", "Last 45 seconds"],
  explain: [
    "Отклик Orca — время запроса с этого устройства. До Bridge — туда и обратно от Мака с Myness. На неподвижном экране кадров меньше.",
    "Orca response measures a request from this device. Bridge RTT is the round trip from the Mac running Myness. Still images need fewer frames.",
  ],
  offline: [
    "Mac не отвечает. Проверь, что он в той же сети и Bridge запущен.",
    "Mac is offline. Check that it’s on this network and Bridge is running.",
  ],
  panelLost: [
    "Нет связи с панелью Orca. Если повторная попытка не поможет, закрой и открой Myness в Orca.",
    "The Orca panel lost its connection. If retrying doesn’t help, close and reopen Myness in Orca.",
  ],
  slowDown: [
    "Orca временно ограничила запросы. Повтори через несколько секунд.",
    "Orca is limiting requests. Try again in a few seconds.",
  ],
  reconnecting: ["Восстанавливаю связь…", "Reconnecting…"],
  busy: [
    "Поток или действие уже открыты в другой панели. Заверши их там.",
    "Another panel is using this stream or action. Finish it there first.",
  ],
  helper: [
    "Установи Myness на Маке с Orca, затем открой панель ещё раз.",
    "Install Myness on the Mac running Orca, then reopen the panel.",
  ],
  version: [
    "Обнови Myness на Маке с Orca для доступа к приложениям.",
    "Update Myness on the Mac running Orca to browse apps.",
  ],
  pairing: ["Подключи Mac в настройках Myness.", "Pair this Mac in Myness settings."],
  noMacs: ["Подключи первый Mac", "Connect your first Mac"],
  pairHint: [
    "Запусти Myness Bridge на другом Маке и добавь его в Myness на Маке с Orca.",
    "Run Myness Bridge on another Mac, then add it to Myness on the Mac running Orca.",
  ],
  denied: [
    "Проверь права Myness Bridge на запись экрана и управление.",
    "Check screen recording and accessibility permissions for Myness Bridge.",
  ],
  blocked: [
    "Mac не принял действие. Проверь, что окно доступно.",
    "The Mac declined the action. Check that the window is available.",
  ],
  confirmation: [
    "На Маке открыто системное подтверждение.",
    "A system confirmation is open on this Mac.",
  ],
  covered: [
    "Впереди другое окно. Выбери нужное окно ещё раз.",
    "Another window is in front. Reselect the window to continue.",
  ],
  gone: [
    "Окно закрылось. Выбери приложение, чтобы открыть его снова.",
    "The window closed. Select the app to reopen it.",
  ],
  video: ["Видео недоступно. Попробуй подключиться снова.", "Video unavailable. Try reconnecting."],
  closed: ["Подключение завершено.", "Connection ended."],
  timeout: [
    "Mac не успел ответить. Обнови список перед повторным действием.",
    "Mac took too long to reply. Refresh before trying again.",
  ],
  rejected: [
    "Не удалось выполнить действие. Проверь состояние приложения на Маке.",
    "Action unavailable. Check the app on the Mac.",
  ],
  failed: ["Не удалось подключиться", "Couldn’t connect"],
  error: ["Не удалось загрузить данные", "Couldn’t load data"],
  updated: ["Обновлено", "Updated"],
  local: ["Связано через Myness", "Paired via Myness"],
  pressed: ["Выбрано", "Selected"],
  selectMac: ["Выбрать Mac", "Choose Mac"],
  saved: ["Сохранено", "Saved"],
  session: ["Сеанс", "Session"],
  backToApps: ["К приложениям", "Back to apps"],
} as const;
export type Label = keyof typeof words;
export type Language = "ru" | "en" | "auto";
export let language: Language = "auto";
let locale = 1;
export function localize(v: unknown) {
  language = v === "ru" || v === "en" ? v : "auto";
  locale =
    language === "ru" || (language === "auto" && /^ru\b/i.test(orca.locale || navigator.language))
      ? 0
      : 1;
  document.documentElement.lang = locale ? "en" : "ru";
}
export const t = (key: Label, args: Record<string, string> = {}) =>
  words[key][locale as 0 | 1].replace(/\{(\w+)\}/g, (_, n: string) => args[n] ?? "");
export const errorText = (code?: string) =>
  t(
    ([
      "offline",
      "panelLost",
      "slowDown",
      "pairing",
      "denied",
      "busy",
      "helper",
      "version",
      "video",
      "timeout",
      "closed",
      "gone",
      "blocked",
      "confirmation",
      "covered",
    ].find((v) => v === code) ?? "rejected") as Label,
  );
// A local session uses the installed Myness app over local IPC. A network
// or Bridge hint is only useful for a paired Mac.
export function connectionText(code: string | undefined, host?: string, app?: string) {
  const local = host === localHost;
  if (code === "gone" && isSimulator(app)) return t("simGone");
  if (local && code === "denied") return t("localRights");
  if (app === androidEmulator && code === "video")
    return t(local ? "localAndroid" : "remoteAndroid");
  if (local && code === "offline") return t("localOffline");
  return errorText(code);
}

export function deviceTitle(app: string, title: string) {
  return app === androidEmulator ? title.replace(/^Android Emulator - (?=.+)/, "") : title;
}

export function windowLabel(app: string, w: RemoteWindow) {
  // Stage Manager can temporarily report the size of the thumbnail.
  if (app === androidEmulator && (!w.visible || Math.min(w.width, w.height) < 120))
    return t("staged");
  return (w.visible ? "" : t("hidden") + "  ·  ") + w.width + " × " + w.height;
}

export function quantity(count: number) {
  if (locale) return count + (count === 1 ? " window" : " windows");
  const mod = count % 10,
    teens = count % 100;
  return (
    count +
    " " +
    (teens >= 11 && teens <= 14
      ? "окон"
      : mod === 1
        ? "окно"
        : mod > 1 && mod < 5
          ? "окна"
          : "окон")
  );
}
export function qualityHint(q: Quality) {
  return t((q + "Hint") as Label);
}
export const unit = (value: number, n = 1) => value.toFixed(n).replace(".", locale ? "." : ",");
