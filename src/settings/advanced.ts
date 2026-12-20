/** Every graphics setting that can be changed by hand: what it is, its range, and what has to be renewed afterwards. */
import { L } from '../core/i18n';
import type { L10n } from '../core/types';
import type { QualityProfile } from './settings';

/** live: at once; image: the lens and film chain; size: resolution; floor: its mirror; exhibits: their shaders or grids; load: after a reload. */
export type Renew = 'live' | 'image' | 'size' | 'floor' | 'exhibits' | 'load';
export type TuneKey = Exclude<keyof QualityProfile, 'name' | 'level'>;
interface Base { key: TuneKey; label: L10n; hint: L10n; renew: Renew; /** Works only with WebGPU. */ gpu?: boolean }
export type Tune = Base & ({ kind: 'range'; min: number; max: number; step: number; fmt?: 'pc' | 'm' | 'hz' | 'ms' | 'x' | 'ev' | 'px' } | { kind: 'bool' } | { kind: 'pick'; options: { v: number; name: L10n }[] });
export interface TuneGroup { title: L10n; items: Tune[] }

const n = (v: number, name?: L10n) => ({ v, name: name ?? L(String(v), String(v)) }), OFF = L('Выкл', 'Off');
const range = (key: TuneKey, label: L10n, min: number, max: number, step: number, fmt: any, hint: L10n, renew: Renew = 'live', gpu = false): Tune => ({ key, label, hint, renew, gpu, kind: 'range', min, max, step, fmt });
const bool = (key: TuneKey, label: L10n, hint: L10n, renew: Renew = 'live', gpu = false): Tune => ({ key, label, hint, renew, gpu, kind: 'bool' });
const pick = (key: TuneKey, label: L10n, options: { v: number; name: L10n }[], hint: L10n, renew: Renew = 'live', gpu = false): Tune => ({ key, label, hint, renew, gpu, kind: 'pick', options });

export const TUNES: TuneGroup[] = [
  { title: L('Рендеринг', 'Rendering'), items: [
    range('pixelRatio', L('Масштаб рендеринга', 'Render scale'), 0.5, 2, 0.05, 'pc', L('Главная нагрузка на видеокарту и видеопамять. Ниже 100 % картинка мягче.', 'The main load on the graphics card and its memory. Below 100 % the picture is softer.'), 'size'),
    range('maxDpr', L('Предел плотности пикселей', 'Pixel density limit'), 1, 3, 0.25, 'x', L('Для экранов с масштабом 150-200 %: выше этого музей не рисуется.', 'For screens at 150-200 % scaling: the museum is never drawn denser.'), 'size'),
    pick('fpsCap', L('Ограничение FPS', 'Frame rate limit'), [n(30), n(45), n(60), n(90), n(120), n(144), n(0, L('Нет', 'None'))], L('Ровный ритм и меньше шума от вентиляторов.', 'An even pace and quieter fans.')),
    pick('target', L('Цель автоподстройки', 'Adaptive target'), [n(30), n(45), n(60), n(90), n(120)], L('Сколько кадров в секунду держит автоподстройка.', 'The frame rate that the adaptive mode holds.')),
    range('minScale', L('Наименьшее разрешение', 'Lowest resolution'), 0.4, 1, 0.05, 'pc', L('Ниже этого автоподстройка не опускается.', 'The adaptive mode never goes below.')),
    range('maxScale', L('Наибольшее разрешение', 'Highest resolution'), 0.5, 1, 0.05, 'pc', L('Выше этого автоподстройка не поднимается.', 'The adaptive mode never goes above.')),
    pick('msaa', L('Сглаживание краёв (MSAA)', 'Edge smoothing (MSAA)'), [n(0, OFF), n(4, L('4x', '4x'))], L('Видеокарта и видеопамять. Смена готовит шейдеры заново, несколько секунд.', 'Graphics card and its memory. A change prepares the shaders again for a few seconds.'), 'image', true),
    bool('smaa', L('Сглаживание картинки (SMAA)', 'Image smoothing (SMAA)'), L('Дешёвое сглаживание готового кадра.', 'Cheap smoothing of the finished picture.'), 'image'),
  ] },
  { title: L('Геометрия', 'Geometry'), items: [
    range('detail', L('Мелкие детали', 'Small parts'), 0.4, 2, 0.1, 'x', L('С какого размера на экране видны винты и провода. Больше: нагружает процессор.', 'How small a screw or a wire may be on screen. More: load on the processor.')),
    range('viewDistance', L('Дальность экспонатов', 'Exhibit distance'), 20, 80, 2, 'm', L('Дальше экспонаты не рисуются. Влияет на процессор.', 'Exhibits farther away are not drawn. Affects the processor.')),
  ] },
  { title: L('Тени', 'Shadows'), items: [
    bool('shadows', L('Тени', 'Shadows'), L('Солнце и прожекторы. Выключение разгружает процессор и видеокарту.', 'Sun and spotlights. Switching them off relieves both processor and graphics card.')),
    pick('shadowSize', L('Карта теней солнца', 'Sun shadow map'), [n(1024), n(2048), n(4096), n(8192)], L('Чёткость теней от окон. Видеопамять: 8192 это 256 МБ.', 'Sharpness of window shadows. Video memory: 8192 takes 256 MB.')),
    range('shadowSoft', L('Мягкость теней', 'Shadow softness'), 0.5, 5, 0.25, 'x', L('Почти не влияет на скорость.', 'Hardly affects speed.')),
    pick('shadowSpots', L('Прожекторы с тенями', 'Spotlights with shadows'), [n(0), n(1), n(2), n(3), n(4)], L('Живые тени ближайших экспонатов. Процессор: каждый прожектор рисует экспонат ещё раз.', 'Live shadows of the nearest exhibits. Processor: each lamp draws an exhibit once more.'), 'exhibits', true),
    pick('shadowEvery', L('Обновление дальних теней', 'Renewal of other shadows'), [n(1, L('каждый кадр', 'every frame')), n(2, L('через 1', 'every 2nd')), n(4, L('через 3', 'every 4th')), n(8, L('через 7', 'every 8th'))], L('Тени ближайшего экспоната обновляются всегда.', 'The shadow of the nearest exhibit is always renewed.'), 'live', true),
    bool('contact', L('Контактные тени', 'Contact shadows'), L('Затемнение под стойками. Очень дёшево.', 'Dark pools under stands. Very cheap.')),
  ] },
  { title: L('Освещение', 'Lighting'), items: [
    bool('ao', L('Затенение в углах (AO)', 'Ambient occlusion'), L('Видеокарта, около 0,5 мс на кадр.', 'Graphics card, about 0.5 ms a frame.'), 'image', true),
    pick('aoSamples', L('Качество AO', 'AO quality'), [n(8), n(12), n(16), n(24), n(32)], L('Меньше зерна в тени углов. Видеокарта.', 'Less grain in dark corners. Graphics card.'), 'image', true),
    pick('aoScale', L('Разрешение AO', 'AO resolution'), [n(0.5, L('50 %', '50 %')), n(0.75, L('75 %', '75 %')), n(1, L('100 %', '100 %'))], L('Видеокарта.', 'Graphics card.'), 'image', true),
    bool('godrays', L('Объёмный свет', 'Volumetric light'), L('Лучи солнца из окон. Видеокарта.', 'Sunbeams from the windows. Graphics card.'), 'image', true),
    pick('raySlices', L('Качество объёмного света', 'Volumetric light quality'), [n(16), n(30), n(48), n(80)], L('Число шагов вдоль луча. Видеокарта.', 'Steps along a beam. Graphics card.'), 'image', true),
    range('haze', L('Дымка', 'Haze'), 0, 2, 0.1, 'x', L('Плотность воздуха в лучах. На скорость не влияет.', 'How thick the air in the beams is. Free.'), 'live', true),
    range('dust', L('Пыль в лучах', 'Dust in the beams'), 0, 1.5, 0.1, 'x', L('Число пылинок. Видеокарта, немного.', 'Number of motes. Graphics card, a little.'), 'live', true),
  ] },
  { title: L('Отражения и порталы', 'Reflections and portals'), items: [
    pick('reflections', L('Отражение в полу атриума', 'Mirror in the atrium floor'), [n(0, OFF), n(0.35, L('35 %', '35 %')), n(0.5, L('50 %', '50 %')), n(0.75, L('75 %', '75 %')), n(1, L('100 %', '100 %'))], L('Атриум рисуется второй раз: процессор и видеокарта.', 'Draws the atrium a second time: processor and graphics card.'), 'floor'),
    pick('portalScale', L('Разрешение порталов и зеркал', 'Resolution of portals and mirrors'), [n(0.5, L('50 %', '50 %')), n(0.6, L('60 %', '60 %')), n(0.8, L('80 %', '80 %')), n(1, L('100 %', '100 %'))], L('Видеокарта и видеопамять.', 'Graphics card and its memory.')),
    pick('portalDepth', L('Глубина порталов в порталах', 'Portals inside portals'), [n(1), n(2), n(3), n(4), n(6)], L('Каждый уровень рисует зал ещё раз: процессор.', 'Every level draws the hall once more: processor.')),
  ] },
  { title: L('Обработка кадра', 'Finishing'), items: [
    bool('bloom', L('Свечение', 'Bloom'), L('Видеокарта, немного.', 'Graphics card, a little.'), 'image'),
    range('bloomPower', L('Сила свечения', 'Bloom strength'), 0, 1, 0.02, 'pc', L('На скорость не влияет.', 'Free.')),
    range('vignette', L('Виньетка', 'Vignette'), 0, 0.8, 0.02, 'pc', L('На скорость не влияет.', 'Free.')),
    range('grain', L('Зерно плёнки', 'Film grain'), 0, 4, 0.1, 'x', L('На скорость не влияет. Немного зерна скрывает ступеньки на тёмных стенах.', 'Free. A little grain hides banding on dark walls.')),
    range('fringe', L('Хроматическая аберрация', 'Chromatic aberration'), 0, 1, 0.05, 'pc', L('Цветная кайма к краям кадра. Видеокарта, немного.', 'Colour fringes towards the edge. Graphics card, a little.'), 'image'),
    range('sharpen', L('Резкость', 'Sharpening'), 0, 1, 0.05, 'pc', L('Помогает при масштабе ниже 100 %. Видеокарта, немного.', 'Helps at render scales below 100 %. Graphics card, a little.'), 'image'),
    pick('toneMap', L('Тональная кривая', 'Tone mapping'), [n(0, L('AgX', 'AgX')), n(1, L('ACES', 'ACES')), n(2, L('Нейтральная', 'Neutral'))], L('Характер светов и насыщенных цветов. На скорость не влияет.', 'How highlights and saturated colours behave. Free.'), 'image'),
    range('ev', L('Экспозиция', 'Exposure'), -2, 2, 0.1, 'ev', L('На скорость не влияет.', 'Free.')),
  ] },
  { title: L('Научные визуализации', 'Scientific visuals'), items: [
    range('raySteps', L('Шаги трассировки фракталов и объёмов', 'Ray steps for fractals and volumes'), 0.4, 2, 0.05, 'x', L('Фракталы, чёрная дыра, орбитали. Видеокарта, сильно вблизи.', 'Fractals, black hole, orbitals. Graphics card, heavy from close by.'), 'exhibits'),
    range('simScale', L('Сетки и частицы', 'Grids and particles'), 0.5, 1.5, 0.05, 'x', L('Размер сеток и число частиц. Уравнения и шаг по времени не меняются.', 'Size of grids and number of particles. Equations and time steps stay the same.'), 'exhibits'),
    range('screenRate', L('Частота экранов приборов', 'Refresh of instrument screens'), 0.25, 2, 0.25, 'x', L('Процессор и загрузка текстур.', 'Processor and texture uploads.')),
  ] },
  { title: L('Активность экспонатов', 'Activity of exhibits'), items: [
    range('activeRadius', L('Полная активность', 'Full activity'), 1.5, 8, 0.5, 'm', L('Ближайший экспонат в этом радиусе всегда считается каждый кадр.', 'The nearest exhibit within this distance is updated in every frame.')),
    range('nearRadius', L('Фоновая активность', 'Background activity'), 6, 30, 1, 'm', L('Внутри: полная частота по мере сил. Снаружи: пониженная.', 'Inside: full rate if time allows. Outside: reduced.')),
    range('stillRadius', L('Неподвижное представление', 'Standing still'), 14, 60, 2, 'm', L('Дальше экспонат виден, но замирает. Процессор.', 'Beyond this an exhibit is visible but stands still. Processor.')),
    range('farHz', L('Частота далёких экспонатов', 'Rate of distant exhibits'), 2, 60, 1, 'hz', L('Обновлений в секунду. Процессор.', 'Updates a second. Processor.')),
    range('budget', L('Бюджет фоновых экспонатов', 'Budget for background exhibits'), 1, 12, 0.5, 'ms', L('Миллисекунды процессора на кадр для всех, кроме активного.', 'Milliseconds of processor time a frame for all but the active one.')),
    bool('pauseHidden', L('Останавливать невидимые', 'Pause hidden exhibits'), L('Состояние сохраняется. Если выключить, они считаются понемногу.', 'Their state is kept. Switched off, they go on little by little.')),
    bool('prime', L('Готовить соседние залы', 'Prepare the next halls'), L('Экспонаты за дверью просыпаются заранее, по одному за кадр.', 'Exhibits behind the next door wake up in advance, one a frame.')),
    pick('culling', L('Отсечение невидимого', 'Culling of the unseen'), [n(0, L('по углу зрения', 'angle of view')), n(1, L('и по дверям', 'and doorways')), n(2, L('и по преградам', 'and obstacles'))], L('Чем строже, тем меньше работы процессору. На картинку не влияет.', 'The stricter, the less work for the processor. The picture is the same.')),
    bool('fullSim', L('Полная симуляция (диагностика)', 'Full simulation (diagnostics)'), L('Все 128 экспонатов считаются всегда. Очень медленно.', 'All 128 exhibits run all the time. Very slow.')),
  ] },
  { title: L('Текстуры', 'Textures'), items: [
    pick('texSize', L('Размер текстур материалов', 'Size of material textures'), [n(512), n(1024), n(2048)], L('Видеопамять. Действует после перезагрузки.', 'Video memory. Takes effect after a reload.'), 'load'),
    pick('anisotropy', L('Анизотропная фильтрация', 'Anisotropic filtering'), [n(1), n(4), n(8), n(16)], L('Чёткость пола и стен под углом. Видеокарта, немного. Действует после перезагрузки.', 'Sharpness of floors and walls at an angle. Graphics card, a little. Takes effect after a reload.'), 'load'),
  ] },
];
export const TUNE = new Map<TuneKey, Tune>(TUNES.flatMap((g) => g.items.map((i) => [i.key, i] as const)));
/** Brings a stored or typed value into the range of the setting; undefined when it makes no sense. */
export function legal(key: TuneKey, v: unknown): number | boolean | undefined {
  const d = TUNE.get(key); if (!d) return undefined;
  if (d.kind === 'bool') return typeof v === 'boolean' ? v : undefined;
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return d.kind === 'range' ? Math.min(d.max, Math.max(d.min, v)) : d.options.some((o) => o.v === v) ? v : undefined;
}
