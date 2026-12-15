"use strict";
const $ = id => document.getElementById(id);
const canvas = $("view");
const { profiles, build, borderRamp, surfaceWidth, stl } = LithoGeometry;
const controls = ["width", "height", "sides", "top", "min", "max"];
const shapeFields = ["arc-angle", "base-thickness"];
const vesselShapes = Object.keys(profiles).filter(key => profiles[key].variants);
const shapeNotes = {
  arc: "Pantalla curva abierta. El soporte circular encaja bajo el arco y se exporta por separado.",
  candle: "Para velas LED. El recipiente queda abierto por arriba.",
  vase: "Florero para flores secas o con un recipiente interior para el agua."
};
const initialCamera = { yaw: -0.33, pitch: 0.19, zoom: 1 };
const camera = { ...initialCamera };
let shape = "flat";
let backlight = true;
let mesh, mountMesh, frame, renderer;
let activePhoto = 0;
let polygonFaces = 6;
const photoPositions = { cylinder: 1, arc: 1, candle: 1, vase: 1 };
const photos = [];
const pendingImports = [];
const toneControls = ["brightness", "contrast", "exposure"];
const photoControls = ["photo-zoom", ...toneControls];
const mountControls = {
  opening: "opening", height: "mount-height", wall: "wall", arms: "arms",
  armWidth: "arm-width", clearance: "clearance"
};
const presetKey = "litum3d-presets-v1";
const presetFields = [...controls, ...Object.values(mountControls), "flat-photos", "light"];
const borderFields = ["border-width", "border-rise"];
const modularFields = ["bed-x", "bed-y", "bed-z", "modular-sectors", "modular-gap", "modular-limit", "modular-tab"];
const ringFields = ["ring-diameter", "ring-hole", "ring-count", "ring-shift"];
let visibleModularPlan = null;
let previewVersion = 0;
let previewTimer;
let viewedRingEdge = null;
const edgeLabels = { top: "Superior", bottom: "Inferior", sides: "Laterales" };
const borderEdges = Object.keys(edgeLabels);
const edgeMeasureFields = borderEdges.flatMap(edge => ["width", "rise"].map(measure => "border-" + edge + "-" + measure));
let individualBordersConfigured = false;
let importVersion = 0;

function landscape() {
  const image = document.createElement("canvas");
  image.width = 720;
  image.height = 510;
  const ctx = image.getContext("2d");
  let seed = 322;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const sky = ctx.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, "#999");
  sky.addColorStop(1, "#f6f6f6");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 720, 510);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(525, 137, 64, 0, 2 * Math.PI);
  ctx.fill();
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = "#ffffff30";
    ctx.fillRect(random() * 720, random() * 273, 4 + random() * 46, 1);
  }
  const ridges = [
    { level: 202, color: "#b1b1b1", peaks: [[165, 138, 137], [280, 208, 148], [398, 157, 118], [590, 102, 122]] },
    { level: 333, color: "#737373", peaks: [[155, 176, 238], [299, 139, 158], [527, 112, 158], [675, 95, 125]] },
    { level: 434, color: "#444", peaks: [[85, 70, 162], [253, 87, 174], [630, 94, 202]] }
  ];
  for (const ridge of ridges) {
    ctx.fillStyle = ridge.color;
    ctx.beginPath();
    ctx.moveTo(0, 510);
    for (let x = 0; x <= 720; x += 3) {
      const peak = Math.max(...ridge.peaks.map(([center, lift, span]) => lift * Math.max(0, 1 - Math.abs(x - center) / span)));
      const rough = 6 * Math.sin(x * 0.071) + 4 * Math.cos(x * 0.173) + 5 * random();
      ctx.lineTo(x, ridge.level - peak + rough);
    }
    ctx.lineTo(720, 510);
    ctx.fill();
  }
  function tree(x, y, height) {
    ctx.fillStyle = random() > 0.4 ? "#282828" : "#363636";
    ctx.fillRect(x - 1, y - height * 0.45, 2, height * 0.5);
    for (let branch = 0; branch < 5; branch++) {
      const tip = y - height + branch * height * 0.13;
      const spread = height * (0.079 + branch * 0.029);
      ctx.beginPath();
      ctx.moveTo(x, tip);
      ctx.lineTo(x + spread, tip + height * 0.38);
      ctx.lineTo(x, tip + height * 0.31);
      ctx.lineTo(x - spread, tip + height * 0.42);
      ctx.fill();
    }
  }
  for (let i = 0; i < 125; i++) {
    const x = random() * 720;
    tree(x, 441 + 15 * Math.sin(x / 80) + random() * 62, 32 + random() * 61);
  }
  return image;
}

function setImage(image, label) {
  const longest = Math.max(image.width, image.height);
  const bitmap = document.createElement("canvas");
  bitmap.width = Math.max(2, Math.round(image.width / longest * 512));
  bitmap.height = Math.max(2, Math.round(image.height / longest * 512));
  const context = bitmap.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, bitmap.width, bitmap.height);
  context.drawImage(image, 0, 0, bitmap.width, bitmap.height);
  const photo = {
    original: bitmap, label, rotation: 0, mirrored: false,
    invert: false, brightness: 0, contrast: 0, exposure: 0, "photo-zoom": 100
  };
  updateImage(photo);
  return photo;
}

function updateImage(photo) {
  const { original, rotation, mirrored, invert } = photo;
  const bitmap = document.createElement("canvas");
  const swapped = rotation % 2 === 1;
  bitmap.width = swapped ? original.height : original.width;
  bitmap.height = swapped ? original.width : original.height;
  const context = bitmap.getContext("2d", { willReadFrequently: true });
  context.translate(bitmap.width / 2, bitmap.height / 2);
  context.scale(mirrored ? -1 : 1, 1);
  context.rotate(rotation * Math.PI / 2);
  context.drawImage(original, -original.width / 2, -original.height / 2);
  const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const tones = new Float32Array(image.width * image.height);
  const exposure = 2 ** photo.exposure;
  const brightness = photo.brightness / 200;
  const contrast = 2 ** (photo.contrast / 50);
  for (let pixel = 0; pixel < tones.length; pixel++) {
    const offset = pixel * 4;
    const tone = (image.data[offset] * 0.2126 + image.data[offset + 1] * 0.7152 + image.data[offset + 2] * 0.0722) / 255;
    const adjusted = Math.min(1, Math.max(0, (tone * exposure + brightness - 0.5) * contrast + 0.5));
    tones[pixel] = invert ? 1 - adjusted : adjusted;
    const gray = tones[pixel] * 255;
    image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = gray;
  }
  context.putImageData(image, 0, 0);
  photo.raster = { width: image.width, height: image.height, tones };
  photo.preview = bitmap;
}

function panelCount() {
  if (shape === "flat") return Number($("flat-photos").value);
  if (Object.hasOwn(photoPositions, shape)) return photoPositions[shape];
  return shape === "polygon" ? polygonFaces : 1;
}

function defaultPhotoFit(shape) {
  return shape === "polygon" ? "cover" : "contain";
}

function photoLayout(options) {
  const profile = profiles[options.shape];
  const defaultFit = defaultPhotoFit(options.shape);
  const span = surfaceWidth(options) / options.panels;
  if (!profile.floor && options.shape !== "cone") return { aspect: span / options.height, defaultFit };

  // The vessel widens and narrows. Measure along its side and fit to the
  // narrowest row so a photo at 100% stays inside its position.
  const steps = 128;
  const radii = Array.from({ length: steps + 1 }, (_, row) => profile.point(0.5, 1 - row / steps, 0, options)[2]);
  const lengths = [0];
  for (let row = 1; row <= steps; row++) {
    lengths.push(lengths[row - 1] + Math.hypot(options.height / steps, radii[row] - radii[row - 1]));
  }
  const minimum = Math.min(...radii);
  const maximum = Math.max(...radii);
  const total = lengths[steps];
  return {
    defaultFit,
    aspect: span * (minimum / (options.width / 2)) / total,
    coverAspect: span * (maximum / (options.width / 2)) / total,
    map(v) {
      const row = v * steps;
      const index = Math.min(steps - 1, Math.floor(row)), fraction = row - index;
      const radius = radii[index] + (radii[index + 1] - radii[index]) * fraction;
      const length = lengths[index] + (lengths[index + 1] - lengths[index]) * fraction;
      return { v: length / total, widthScale: radius / minimum, coverWidthScale: radius / maximum };
    }
  };
}

function showPhoto() {
  const photo = photos[activePhoto];
  const label = photo?.label ?? "Sin foto";
  $("photo-name").textContent = label;
  $("photo-name").title = label;
  $("remove-photo").hidden = !photo || panelCount() === 1;
  $("invert").checked = photo?.invert ?? false;
  $("invert").disabled = !photo;
  $("image-editor").hidden = !photo;
  const fitMode = photo?.fit ?? defaultPhotoFit(shape);
  $("photo-fit").value = fitMode;
  $("photo-fit").options[0].text = shape === "polygon" ? "Llenar cara" : "Llenar espacio";
  $("photo-x").value = photo?.positionX ?? 0;
  $("photo-y").value = photo?.positionY ?? 0;
  const thumb = $("thumb");
  const preview = thumb.getContext("2d");
  preview.fillStyle = "#101110";
  preview.fillRect(0, 0, thumb.width, thumb.height);
  if (photo) {
    const bitmap = photo.preview;
    const originalAspect = bitmap.width / bitmap.height;
    const layout = photoLayout({
      shape, width: $("width").valueAsNumber, height: $("height").valueAsNumber,
      panels: panelCount(), sides: polygonFaces, "arc-angle": $("arc-angle").valueAsNumber,
      variant: $(shape + "-profile")?.value, top: $("top").valueAsNumber
    });
    const fitted = fitMode === "cover" ? layout.coverAspect ?? layout.aspect : layout.aspect;
    const aspect = fitted > 0 && Number.isFinite(fitted) ? fitted : originalAspect;
    const height = Math.min(thumb.height, thumb.width / aspect);
    const width = height * aspect;
    const left = (thumb.width - width) / 2, top = (thumb.height - height) / 2;
    const fit = fitMode === "cover" ? Math.max : Math.min;
    const scale = fit(width / bitmap.width, height / bitmap.height) * photo["photo-zoom"] / 100;
    const panX = (photo.positionX ?? 0) * Math.max(0, bitmap.width * scale - width) / 200;
    const panY = (photo.positionY ?? 0) * Math.max(0, bitmap.height * scale - height) / 200;
    preview.save();
    preview.beginPath();
    preview.rect(left, top, width, height);
    preview.clip();
    preview.fillStyle = "#fff";
    preview.fillRect(left, top, width, height);
    preview.drawImage(bitmap, (thumb.width - bitmap.width * scale) / 2 - panX,
      (thumb.height - bitmap.height * scale) / 2 - panY, bitmap.width * scale, bitmap.height * scale);
    preview.restore();
  }
  for (const id of photoControls) {
    $(id).value = photo?.[id] ?? $(id).defaultValue;
    const unit = id === "exposure" ? " EV" : id === "photo-zoom" ? " %" : "";
    $(id + "-value").textContent = $(id).valueAsNumber.toLocaleString("es") + unit;
  }
  $("mirror-image").setAttribute("aria-pressed", String(photo?.mirrored ?? false));
}

function renderSlots() {
  const count = panelCount();
  activePhoto = Math.min(activePhoto, count - 1);
  $("flat-photos-field").hidden = shape !== "flat";
  const adjustable = Object.hasOwn(photoPositions, shape);
  $("wrap-photos-field").hidden = !adjustable;
  $("wrap-photos-count").textContent = count === 1 ? "1 posición de foto" : count + " posiciones de foto";
  $("wrap-remove").disabled = count === 1;
  $("file").multiple = adjustable || shape === "flat" || shape === "polygon";
  $("photo-hint").textContent = $("file").multiple ? "Selecciona o arrastra fotos" : "Selecciona o arrastra una foto";
  const slots = $("photo-slots");
  slots.hidden = count === 1;
  slots.replaceChildren();
  if (count > 1) for (let index = 0; index < count; index++) {
    const button = document.createElement("button");
    const title = (shape === "polygon" ? "Cara " : "Posición ") + (index + 1);
    button.type = "button";
    button.textContent = title;
    button.title = photos[index]?.label ?? "Sin foto";
    button.setAttribute("aria-label", title + " · " + button.title);
    button.setAttribute("aria-pressed", String(index === activePhoto));
    button.dataset.filled = String(Boolean(photos[index]));
    button.onclick = () => {
      activePhoto = index;
      for (const slot of slots.children) slot.setAttribute("aria-pressed", String(slot === button));
      showPhoto();
    };
    slots.append(button);
  }
  showPhoto();
}

function samplePhoto(index, u, v, layout, mapped) {
  const photo = photos[index];
  if (!photo) return 1;
  const raster = photo.raster;
  const zoom = photo["photo-zoom"] / 100;
  const cover = (photo.fit ?? layout.defaultFit) === "cover";
  const aspect = cover ? layout.coverAspect ?? layout.aspect : layout.aspect;
  const widthScale = (cover ? mapped?.coverWidthScale : mapped?.widthScale) ?? 1;
  const ratio = aspect / (raster.width / raster.height);
  const fit = cover ? Math.min : Math.max;
  const spanX = fit(1, ratio) * widthScale / zoom, spanY = fit(1, 1 / ratio) / zoom;
  const panX = (photo.positionX ?? 0) * Math.max(0, 1 - spanX) / 200;
  const panY = (photo.positionY ?? 0) * Math.max(0, 1 - spanY) / 200;
  u = 0.5 + (u - 0.5) * spanX + panX;
  v = 0.5 + (v - 0.5) * spanY + panY;
  if (cover && zoom >= 1) {
    u = Math.max(0, Math.min(1, u));
    v = Math.max(0, Math.min(1, v));
  }
  if (u < 0 || v < 0 || u > 1 || v > 1) return 1;
  const x = u * (raster.width - 1), y = v * (raster.height - 1);
  const ix = Math.floor(x), iy = Math.floor(y);
  function luminance(column, row) {
    return raster.tones[row * raster.width + column];
  }
  const right = Math.min(ix + 1, raster.width - 1), lower = Math.min(iy + 1, raster.height - 1);
  const upperTone = luminance(ix, iy) * (1 - x + ix) + luminance(right, iy) * (x - ix);
  const lowerTone = luminance(ix, lower) * (1 - x + ix) + luminance(right, lower) * (x - ix);
  return upperTone * (1 - y + iy) + lowerTone * (y - iy);
}

function sample(u, v, options, layout = photoLayout(options)) {
  const count = options.panels;
  const mapped = layout?.map?.(v);
  const row = mapped?.v ?? v;
  if (count === 1) return samplePhoto(0, u, row, layout, mapped);
  const section = u * count;
  const seam = Math.round(section);
  if (Math.abs(section - seam) < 1e-8 &&
      (profiles[options.shape].closed || (seam > 0 && seam < count))) {
    const left = (seam + count - 1) % count;
    return (samplePhoto(left, 1, row, layout, mapped) + samplePhoto(seam % count, 0, row, layout, mapped)) / 2;
  }
  const index = Math.min(count - 1, Math.floor(section));
  return samplePhoto(index, section - index, row, layout, mapped);
}

function buildPhotoMesh(options, resolution, connection) {
  const layout = photoLayout(options);
  return build(options, (u, v) => sample(u, v, options, layout), resolution, connection);
}

function readBorder(prefix) {
  const width = $(prefix + "-width"), rise = $(prefix + "-rise");
  if (!width.value || !rise.value || !width.validity.valid || !rise.validity.valid) {
    throw new Error("Revisa el ancho y la altura de los bordes activos.");
  }
  return { width: width.valueAsNumber, rise: rise.valueAsNumber };
}

function readBorders(options) {
  const closed = profiles[options.shape].closed;
  const independent = $("border-independent").checked;
  const shared = independent ? null : readBorder("border");
  const edges = {};
  for (const edge of borderEdges) {
    if (edge === "sides" && closed) continue;
    const prefix = "border-" + edge;
    edges[edge] = independent ? ($(prefix + "-enabled").checked ? readBorder(prefix) : null) : shared;
  }
  const reach = border => border ? border.width + borderRamp(border.width) : 0;
  if (reach(edges.top) + reach(edges.bottom) >= options.height ||
      2 * reach(edges.sides) >= surfaceWidth(options)) {
    throw new Error("Reduce el ancho del borde para dejar espacio para la imagen.");
  }
  return shared ?? edges;
}

function settings() {
  const options = { shape, panels: panelCount() };
  if (profiles[shape].variants) options.variant = $(shape + "-profile").value;
  const field = profiles[shape].field;
  const activeControls = shapeFields.includes(field) ? [...controls, field] : controls;
  for (const id of activeControls) {
    const input = $(id);
    if (!input.validity.valid || input.value === "") {
      throw new Error("Revisa los límites de las dimensiones y el grosor.");
    }
    options[id] = input.valueAsNumber;
  }
  if (options.max <= options.min) throw new Error("El grosor máximo debe superar al mínimo.");
  if ($("border-enabled").checked) options.border = readBorders(options);
  return options;
}

function modularActive() {
  return shape === "cylinder" && $("modular-enabled").checked;
}

function modularSettings(options, withRing = $("ring-clip-enabled").checked) {
  const puzzle = $("modular-puzzle").checked;
  const [x, y, z, sectors, gap, limit, tab] = (puzzle ? modularFields : modularFields.slice(0, 5)).map(id => {
    const input = $(id);
    if (!input.validity.valid || !input.value) throw new Error("Revisa las medidas de la impresora y el número de sectores.");
    return input.valueAsNumber;
  });
  if (sectors === 1 || sectors === 2) throw new Error("Elige auto o al menos tres sectores.");
  if (puzzle) {
    if (!withRing) return LithoGeometry.puzzlePlan(options, x, y, z, sectors, { limit, tab, gap });
    const [diameter, hole, count, shift] = ringFields.map(id => {
      const input = $(id);
      if (!input.validity.valid || !input.value) throw new Error("Revisa las medidas del enganche.");
      return input.valueAsNumber;
    });
    const edge = $("ring-edge").value;
    const ring = { ...LithoGeometry.ringClipProfile(options.width, diameter, hole, $("ring-placement").value), edge, count, shift };
    const extraHeight = ring.rise * (edge === "both" ? 2 : 1);
    const plan = LithoGeometry.puzzlePlan(options, x - ring.reach, y - ring.reach, z - extraHeight, sectors, { limit, tab, gap });
    plan.ring = ring;
    LithoGeometry.clipIntervals(plan, 0);
    LithoGeometry.clipIntervals(plan, plan.rows - 1);
    plan.bounds = [plan.bounds[0] + ring.reach, plan.bounds[1] + ring.reach, plan.bounds[2] + extraHeight];
    return plan;
  }
  return { ...LithoGeometry.modularPlan(options, x, y, z, sectors), gap };
}

function updateModular(options) {
  const version = ++previewVersion;
  clearTimeout(previewTimer);
  visibleModularPlan = null;
  $("modular-export").disabled = true;
  $("ring-trial-export").disabled = true;
  $("ring-look").disabled = true;
  if (!modularActive()) {
    viewedRingEdge = null;
    return;
  }
  const puzzle = $("modular-puzzle").checked;
  const wantsRing = puzzle && $("ring-clip-enabled").checked;
  if (!wantsRing) viewedRingEdge = null;
  const ringStatus = $("ring-status");
  ringStatus.hidden = true;
  ringStatus.removeAttribute("data-invalid");
  const diameter = $("ring-diameter").valueAsNumber;
  const target = LithoGeometry.ringClipScreenDiameter(diameter, $("ring-hole").valueAsNumber, $("ring-placement").value);
  $("ring-match").textContent = Number.isFinite(target) ?
    "Ajustar pantalla a " + target.toLocaleString("es", {maximumFractionDigits: 1}) + " mm" : "Ajustar pantalla al aro";
  $("ring-clip-panel").hidden = !puzzle;
  $("ring-clip-settings").hidden = !$("ring-clip-enabled").checked;
  $("modular-tab-field").hidden = !puzzle;
  $("modular-limit-field").hidden = !puzzle;
  $("modular-note").textContent = puzzle ?
    "Los cantos encajan dentro del grosor de la pantalla. El ZIP incluye dos piezas de prueba." :
    "Une los sectores a tope y pega los refuerzos curvos por dentro.";
  const status = $("modular-plan");
  status.removeAttribute("data-invalid");
  if (!options) {
    status.textContent = "Revisa las medidas del modelo.";
    return;
  }
  try {
    let plan;
    try {
      plan = modularSettings(options);
      visibleModularPlan = plan;
    } catch (error) {
      if (!wantsRing) throw error;
      ringStatus.textContent = error.message + " La vista muestra las piezas sin clips y la exportación queda pendiente.";
      ringStatus.dataset.invalid = "true";
      ringStatus.hidden = false;
      plan = modularSettings(options, false);
    }
    const bounds = plan.bounds.map(value => (Math.ceil(value * 10) / 10).toLocaleString("es")).join(" × ");
    status.textContent = `${plan.sectors * plan.rows} piezas · ${plan.sectors} sectores × ${plan.rows} filas · Hasta ${bounds} mm por pieza`;
    $("modular-export").disabled = !visibleModularPlan;
    $("ring-trial-export").disabled = !plan.ring;
    $("ring-look").disabled = !plan.ring || !renderer;
    if (plan.ring) {
      const clips = plan.sectors * plan.ring.count * (plan.ring.edge === "both" ? 2 : 1);
      const edgeLabel = { top: "arriba", bottom: "abajo", both: "repartidas entre arriba y abajo" };
      ringStatus.textContent = clips + " pestañas " + edgeLabel[plan.ring.edge] + ". Mira el borde desde el interior.";
      ringStatus.hidden = false;
      if (viewedRingEdge !== plan.ring.edge) {
        viewedRingEdge = plan.ring.edge;
        aimAtRing();
      }
    }
    if (plan.ring && $("ring-preview").checked) {
      renderer?.upload(centerTrial(ringTrial(options, plan)));
    } else if (renderer) {
      status.textContent += " · Preparando vista 3D";
      previewTimer = setTimeout(() => buildModularPreview(options, plan, version, bounds), 160);
    }
  } catch (error) {
    status.textContent = error.message;
    status.dataset.invalid = "true";
  }
}

function aimAtRing() {
  camera.pitch = visibleModularPlan?.ring?.edge === "bottom" ? -0.84 : 0.84;
  redraw();
}

function modularPartBuilder(options, plan) {
  const layout = photoLayout(options);
  const tone = (u, v) => sample(u, v, options, layout);
  const makePart = plan.puzzle ? LithoGeometry.puzzlePiece : LithoGeometry.modularPiece;
  return (column, row) => makePart(options, tone, plan, column, row);
}

async function buildModularPreview(options, plan, version, bounds) {
  try {
    const pieces = [];
    const buildPart = modularPartBuilder(options, plan);
    for (let row = 0; row < plan.rows; row++) {
      for (let column = 0; column < plan.sectors; column++) {
        if (version !== previewVersion || !renderer) return;
        pieces.push(buildPart(column, row));
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (version !== previewVersion || !renderer) return;
    const separated = $("modular-explode").checked;
    renderer.upload(LithoGeometry.assembleModular(options, plan, pieces, separated ? Math.max(6, options.width * 0.04) : 0));
    $("modular-plan").textContent = `${pieces.length} piezas · ${plan.sectors} sectores × ${plan.rows} filas · Hasta ${bounds} mm por pieza · ${separated ? "Piezas separadas" : "Vista ensamblada"}`;
    redraw();
  } catch (error) {
    if (version !== previewVersion) return;
    $("modular-plan").textContent = "No se pudo preparar la vista por piezas. " + error.message;
    $("modular-plan").dataset.invalid = "true";
  }
}

function ringTrial(options, plan) {
  const height = plan.tab + 12;
  const settings = { ...options, height };
  const ring = { ...plan.ring, count: 1, shift: 0, edge: plan.ring.edge === "bottom" ? "bottom" : "top" };
  const trial = { ...plan, ring, arc: plan.tab + 14, rowHeight: height, rows: 1, rotation: 0 };
  return LithoGeometry.puzzlePiece(settings, () => 0.55, trial, 0, 0);
}

function centerTrial(trial) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < trial.vertices.length; index += 4) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], trial.vertices[index + axis]);
    max[axis] = Math.max(max[axis], trial.vertices[index + axis]);
  }
  for (let index = 0; index < trial.vertices.length; index += 4) for (let axis = 0; axis < 3; axis++) {
    trial.vertices[index + axis] -= (min[axis] + max[axis]) / 2;
  }
  trial.options = { ...trial.options, width: max[0] - min[0], height: max[1] - min[1] };
  trial.bedY = -trial.options.height / 2;
  return trial;
}

function regenerate() {
  const modular = modularActive();
  $("modular-section").hidden = shape !== "cylinder";
  $("modular-options").hidden = !modular;
  $("lamp-section").hidden = modular;
  $("width").max = modular ? 1000 : 350;
  $("width").step = modular ? 0.1 : 1;
  if (modular && document.activeElement !== $("modular-circumference")) {
    $("modular-circumference").value = $("width").value ? (Math.PI * $("width").valueAsNumber).toFixed(1) : "";
  }
  $("height").max = modular ? 1000 : 350;
  $("export").hidden = modular;
  $("border-options").hidden = !$("border-enabled").checked;
  const independent = $("border-independent").checked;
  $("border-shared").hidden = independent;
  $("border-individual").hidden = !independent;
  $("border-sides-group").hidden = profiles[shape].closed;
  for (const edge of borderEdges) {
    $("border-" + edge + "-measures").hidden = !$("border-" + edge + "-enabled").checked;
  }
  $("border-note").textContent = "La altura adicional se suma al grosor máximo.";
  $("border-note").removeAttribute("data-invalid");
  try {
    mesh = buildPhotoMesh(settings());
  } catch (error) {
    updateModular(null);
    $("status").textContent = error.message;
    if ($("border-enabled").checked && error.message.includes("borde")) {
      $("border-note").textContent = error.message;
      $("border-note").dataset.invalid = "true";
    }
    $("export").disabled = true;
    $("lamp-export").disabled = true;
    $("lamp-join").disabled = true;
    $("lamp-view").disabled = true;
    return;
  }
  $("export").disabled = false;
  $("status").textContent = renderer ? "Las fotografías se procesan en tu navegador." : "Vista 3D no disponible. Puedes seguir exportando STL.";
  const { width, height } = mesh.options;
  $("size").textContent = `${shape !== "flat" ? "Ø " : ""}${width} × ${height} mm`;
  if (modular) mountMesh = null;
  else updateMount();
  updateModular(mesh.options);
}

function mountSettings() {
  const options = {};
  for (const [key, id] of Object.entries(mountControls)) {
    const input = $(id);
    if (!input.validity.valid || input.value === "") throw new Error("Revisa las medidas del soporte.");
    options[key] = input.valueAsNumber;
  }
  return options;
}

function updateMount() {
  const active = !modularActive() && LampMount.supports(shape) && $("lamp-enabled").checked;
  $("lamp-options").hidden = !active;
  const fit = $("lamp-fit");
  fit.textContent = "Mide el paso del portalámparas para ajustar el orificio.";
  fit.dataset.invalid = "false";
  mountMesh = null;
  if (active) {
    try {
      mountMesh = LampMount.build(settings(), mountSettings());
    } catch (error) {
      fit.dataset.invalid = "true";
      fit.textContent = error.message;
    }
  }
  $("lamp-export").disabled = !mountMesh;
  $("lamp-join").disabled = !mountMesh || !LampMount.supportsJoined(shape);
  $("lamp-view").disabled = !mountMesh || !renderer;
  renderer?.upload(mesh, mountMesh);
  redraw();
}

function createRenderer() {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!gl) return null;
  function shader(type, source) {
    const result = gl.createShader(type);
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
    return result;
  }
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec4 point;
    uniform vec4 orbit;
    uniform vec4 view;
    out vec3 position;
    out vec3 model;
    out float thickness;
    void main() {
      vec3 p=point.xyz*view.x;
      model=p;
      vec3 q=vec3(orbit.x*p.x+orbit.y*p.z,p.y,-orbit.y*p.x+orbit.x*p.z);
      position=vec3(q.x,orbit.z*q.y-orbit.w*q.z,orbit.w*q.y+orbit.z*q.z);
      float depth=3.3-position.z;
      gl_Position=vec4(position.x*view.y,position.y*view.z,depth*1.078-0.83,depth);
      thickness=point.w;
    }`));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    in vec3 position;
    in vec3 model;
    in float thickness;
    uniform vec4 material;
    uniform bool floorPass;
    out vec4 color;
    void main() {
      if(floorPass) {
        vec2 scaled=model.xz*9.0;
        vec2 grid=abs(fract(scaled-0.5)-0.5)/max(fwidth(scaled),0.001);
        float line=1.0-min(min(grid.x,grid.y),1.0);
        float fade=1.0-smoothstep(0.7,2.4,length(model.xz));
        float shadow=0.40*exp(-dot(model.xz,model.xz)*9.0);
        color=vec4(mix(vec3(0.022,0.018,0.013),vec3(0.48,0.38,0.29),line),max(shadow,fade*line*0.28));
        return;
      }
      vec3 normal=normalize(cross(dFdx(position),dFdy(position)));
      float diffuse=max(dot(normal,normalize(vec3(-0.4,0.65,1.0))),0.0);
      vec3 relief=vec3(0.86,0.80,0.70)*(0.30+0.70*diffuse);
      if(thickness < -2.0 && material.z > 0.5) {
        color=vec4(vec3(0.15,0.76,1.0)*(0.64+0.36*diffuse),1.0);
        return;
      }
      if(thickness<0.0) {
        color=vec4(vec3(0.85,0.62,0.40)*(0.48+0.52*diffuse),1.0);
        return;
      }
      float transmission=exp(-0.77*thickness);
      vec3 warm=vec3(1.0,0.68,0.36)*pow(transmission,0.65)*material.x*1.35;
      vec3 lit=relief*0.30 + warm;
      color=vec4(mix(relief,lit,material.y),1.0);
    }`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniforms = Object.fromEntries(["orbit", "view", "material", "floorPass"].map(key => [key, gl.getUniformLocation(program, key)]));
  const vertex = gl.createBuffer(), triangles = gl.createBuffer(), floor = gl.createBuffer();
  let count = 0;
  let displayed;
  function useVertex(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  }
  return {
    upload(next, support) {
      displayed = next;
      let points = next.vertices;
      let indices = next.triangles;
      if (support) {
        points = new Float32Array(next.vertices.length + support.vertices.length);
        points.set(next.vertices);
        points.set(support.vertices, next.vertices.length);
        indices = new Uint32Array(next.triangles.length + support.triangles.length);
        indices.set(next.triangles);
        const offset = next.vertices.length / 4;
        for (let i = 0; i < support.triangles.length; i++) indices[next.triangles.length + i] = support.triangles[i] + offset;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, vertex);
      gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      count = indices.length;
      const edge = Math.max(next.options.width, next.options.height) * 3;
      const bottom = (support?.bedY ?? -next.options.height / 2) - 1.4;
      gl.bindBuffer(gl.ARRAY_BUFFER, floor);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        -edge, bottom, -edge, 0, -edge, bottom, edge, 0, edge, bottom, -edge, 0,
        edge, bottom, -edge, 0, -edge, bottom, edge, 0, edge, bottom, edge, 0
      ]), gl.STATIC_DRAW);
    },
    draw() {
      const pixelRatio = Math.min(devicePixelRatio || 1, 2);
      const width = Math.round(canvas.clientWidth * pixelRatio), height = Math.round(canvas.clientHeight * pixelRatio);
      if (!width || !height) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform4f(uniforms.orbit, Math.cos(camera.yaw), Math.sin(camera.yaw), Math.cos(camera.pitch), Math.sin(camera.pitch));
      const aspect = width / height;
      const fit = 4.5 * camera.zoom * Math.min(1, aspect);
      const { width: modelWidth, height: modelHeight } = displayed.options;
      const modelScale = Math.max(modelWidth, modelHeight);
      gl.uniform4f(uniforms.view, 1 / modelScale, fit / aspect, fit, 0);
      gl.uniform4f(uniforms.material, Number($("light").value) / 100, Number(backlight), Number($("ring-highlight").checked), 0);
      useVertex(vertex);
      gl.uniform1i(uniforms.floorPass, 0);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      if (camera.pitch < -0.18) return;
      useVertex(floor);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(uniforms.floorPass, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
    }
  };
}

function redraw() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => { if (mesh) renderer?.draw(); });
}

function chooseShape(key) {
  shape = key;
  for (const button of $("shapes").children) button.setAttribute("aria-pressed", String(button.dataset.shape === key));
  const selected = profiles[key];
  $("lamp-toggle").hidden = !LampMount.supports(key);
  $("lamp-unavailable").hidden = LampMount.supports(key);
  $("lamp-options").hidden = !LampMount.supports(key) || !$("lamp-enabled").checked;
  $("lamp-join").hidden = !LampMount.supportsJoined(key);
  $("width-caption").textContent = key === "flat" ? "Ancho" : "Diámetro base";
  $("shape-note").hidden = !shapeNotes[key];
  $("shape-note").textContent = shapeNotes[key] ?? "";
  for (const vessel of vesselShapes) $(vessel + "-profile-field").hidden = vessel !== key;
  for (const field of ["sides", "top", ...shapeFields]) {
    $(field + "-field").hidden = selected.field !== field;
    if (selected.field !== field && (!$(field).validity.valid || !$(field).value)) {
      $(field).value = field === "sides" ? polygonFaces : $(field).defaultValue;
    }
  }
  renderSlots();
  regenerate();
}

function readPresets() {
  const stored = JSON.parse(localStorage.getItem(presetKey) ?? "[]");
  if (!Array.isArray(stored)) return [];
  return stored.filter(preset => preset && typeof preset.name === "string" &&
    Object.hasOwn(profiles, preset.shape) && preset.values &&
    presetFields.every(id => typeof preset.values[id] === "string"));
}

function updatePresetButtons() {
  const selected = Boolean($("preset-list").value);
  $("preset-load").disabled = !selected;
  $("preset-remove").disabled = !selected;
}

function showPresets(presets, selected = "") {
  const list = $("preset-list");
  list.replaceChildren(new Option("Seleccionar", ""));
  for (const preset of presets) list.add(new Option(preset.name, preset.name));
  list.value = presets.some(preset => preset.name === selected) ? selected : "";
  updatePresetButtons();
}

function refreshPresets() {
  try {
    showPresets(readPresets(), $("preset-list").value);
  } catch {
    $("preset-status").textContent = "No se pudo acceder a los preajustes de este navegador.";
  }
}

function writePresets(presets, selected, message) {
  localStorage.setItem(presetKey, JSON.stringify(presets));
  showPresets(presets, selected);
  $("preset-status").textContent = message;
}

$("preset-form").onsubmit = event => {
  event.preventDefault();
  const name = $("preset-name").value.trim();
  if (!name) {
    $("preset-status").textContent = "Escribe un nombre para el preajuste.";
    return;
  }
  const lamp = !modularActive() && LampMount.supports(shape) && $("lamp-enabled").checked;
  try {
    const options = settings();
    if (modularActive()) modularSettings(options);
    if (lamp && !mountMesh) throw new Error("Revisa las medidas del soporte antes de guardar.");
  } catch (error) {
    $("preset-status").textContent = error.message;
    return;
  }
  try {
    const presets = readPresets();
    const previous = presets.findIndex(preset => preset.name === name);
    const fields = [...presetFields, ...borderFields, ...edgeMeasureFields, ...shapeFields, ...modularFields, ...ringFields, ...vesselShapes.map(key => key + "-profile")];
    const values = Object.fromEntries(fields.map(id => {
      const control = $(id);
      return [id, control.validity.valid && control.value ? control.value : control.defaultValue];
    }));
    const edges = individualBordersConfigured || $("border-independent").checked ?
      Object.fromEntries(borderEdges.map(edge => [edge, $("border-" + edge + "-enabled").checked])) : null;
    const preset = {
      name, shape, lamp, backlight, border: $("border-enabled").checked,
      independentBorders: $("border-independent").checked, edges, photoPositions,
      modular: modularActive(), puzzle: $("modular-puzzle").checked,
      ringClip: $("ring-clip-enabled").checked, ringEdge: $("ring-edge").value,
      ringPlacement: $("ring-placement").value, values
    };
    if (previous < 0) presets.push(preset);
    else presets[previous] = preset;
    writePresets(presets, name, previous < 0 ? "Preajuste guardado." : "Preajuste actualizado.");
  } catch {
    $("preset-status").textContent = "No se pudo guardar el preajuste en este navegador.";
  }
};

$("preset-list").onchange = updatePresetButtons;
$("preset-load").onclick = () => {
  try {
    const preset = readPresets().find(item => item.name === $("preset-list").value);
    if (!preset) { refreshPresets(); return; }
    for (const id of presetFields) $(id).value = preset.values[id];
    $("modular-enabled").checked = preset.modular === true;
    $("modular-puzzle").checked = preset.puzzle ?? !preset.modular;
    for (const id of modularFields) $(id).value = preset.values[id] ?? $(id).defaultValue;
    for (const id of ringFields) $(id).value = preset.values[id] ?? $(id).defaultValue;
    $("ring-clip-enabled").checked = preset.ringClip === true;
    $("ring-edge").value = preset.ringEdge ?? "top";
    $("ring-placement").value = preset.ringPlacement ?? (preset.ringClip ? "outside" : "inside");
    $("ring-preview").checked = false;
    for (const id of [...borderFields, ...edgeMeasureFields, ...shapeFields]) $(id).value = preset.values[id] ?? $(id).defaultValue;
    $("border-independent").checked = preset.independentBorders === true;
    individualBordersConfigured = Boolean(preset.edges);
    for (const edge of borderEdges) $("border-" + edge + "-enabled").checked = preset.edges?.[edge] !== false;
    for (const key of vesselShapes) {
      const id = key + "-profile";
      const variant = preset.values[id];
      $(id).value = Object.hasOwn(profiles[key].variants, variant) ? variant : $(id).options[0].value;
    }
    $("border-enabled").checked = preset.border === true;
    polygonFaces = $("sides").valueAsNumber;
    for (const key of Object.keys(photoPositions)) {
      const count = preset.photoPositions?.[key] ?? (key === "cylinder" ? preset.cylinderPhotos : 1);
      photoPositions[key] = Number.isSafeInteger(count) && count > 0 ? count : 1;
    }
    $("lamp-enabled").checked = preset.lamp === true;
    $("preset-name").value = preset.name;
    $("light-value").textContent = $("light").value + " %";
    lighting(preset.backlight === true);
    chooseShape(preset.shape);
    $("preset-status").textContent = "Preajuste cargado. Ya puedes añadir tus fotos.";
  } catch {
    $("preset-status").textContent = "No se pudo cargar el preajuste.";
  }
};

$("preset-remove").onclick = () => {
  try {
    const name = $("preset-list").value;
    writePresets(readPresets().filter(preset => preset.name !== name), "", "Preajuste borrado.");
    if ($("preset-name").value === name) $("preset-name").value = "";
  } catch {
    $("preset-status").textContent = "No se pudo borrar el preajuste.";
  }
};

window.addEventListener("storage", event => {
  if (event.key === presetKey || event.key === null) refreshPresets();
});

async function importPhotos(files) {
  if (!files.length) return;
  const version = ++importVersion;
  if (shape === "flat" && files.length > 1) {
    $("flat-photos").value = Math.max(panelCount(), Math.min(3, files.length));
  }
  if (Object.hasOwn(photoPositions, shape)) photoPositions[shape] = Math.max(photoPositions[shape], files.length);
  const capacity = panelCount();
  const start = files.length === 1 ? activePhoto : 0;
  const selected = files.slice(0, capacity - start);
  if (files.length > 1) activePhoto = 0;
  const results = await Promise.all(selected.map(async (file, offset) => {
    const index = start + offset;
    pendingImports[index] = version;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (pendingImports[index] !== version) return "superseded";
      photos[index] = setImage(image, file.name);
      return "loaded";
    } catch {
      return "failed";
    } finally {
      URL.revokeObjectURL(url);
    }
  }));
  renderSlots();
  regenerate();
  if (version !== importVersion || $("export").disabled) return;
  const loaded = results.filter(result => result === "loaded").length;
  const failed = results.filter(result => result === "failed").length;
  const skipped = files.length - selected.length;
  const feedback = [];
  if (loaded) feedback.push(loaded === 1 ? "1 foto cargada" : loaded + " fotos cargadas");
  if (failed) feedback.push(failed + " archivos sin abrir. Prueba con JPG, PNG o WebP.");
  if (skipped) feedback.push(skipped + " archivos fuera del límite (" + capacity + ")");
  if (feedback.length) $("status").textContent = feedback.join(" · ");
}

for (const [key, profile] of Object.entries(profiles)) {
  const button = document.createElement("button");
  button.dataset.shape = key;
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = profile.icon;
  button.append(icon, profile.label);
  button.addEventListener("click", () => chooseShape(key));
  $("shapes").append(button);
}
for (const key of vesselShapes) {
  const select = $(key + "-profile");
  for (const [value, variant] of Object.entries(profiles[key].variants)) select.add(new Option(variant.label, value));
  select.onchange = () => { showPhoto(); regenerate(); };
}
for (const id of [...controls, ...shapeFields]) $(id).addEventListener("input", () => {
  if (id === "sides" && $("sides").value && $("sides").validity.valid) {
    polygonFaces = $("sides").valueAsNumber;
    renderSlots();
  }
  if (["width", "height", "top", "arc-angle"].includes(id)) showPhoto();
  regenerate();
});
$("flat-photos").onchange = () => { renderSlots(); regenerate(); };
$("wrap-add").onclick = () => {
  activePhoto = photoPositions[shape]++;
  renderSlots();
  regenerate();
};
$("wrap-remove").onclick = () => {
  if (photoPositions[shape] <= 1) return;
  photoPositions[shape]--;
  renderSlots();
  regenerate();
};
for (const edge of borderEdges) {
  const group = $("border-edge-template").content.firstElementChild.cloneNode(true);
  const prefix = "border-" + edge;
  group.id = prefix + "-group";
  group.querySelector("legend").textContent = edgeLabels[edge];
  group.querySelector(".fields").id = prefix + "-measures";
  for (const key of ["enabled", "width", "rise"]) group.querySelector("[data-edge-" + key + "]").id = prefix + "-" + key;
  $("border-individual").append(group);
}
for (const id of ["border-enabled", ...borderFields, ...edgeMeasureFields, ...borderEdges.map(edge => "border-" + edge + "-enabled")]) {
  $(id).addEventListener("input", regenerate);
}
for (const id of ["modular-enabled", "modular-puzzle", "modular-explode", ...modularFields]) $(id).addEventListener("input", regenerate);
for (const id of ["ring-clip-enabled", "ring-edge", "ring-placement", "ring-preview", ...ringFields]) $(id).addEventListener("input", regenerate);
$("ring-highlight").oninput = redraw;
$("ring-look").onclick = aimAtRing;
$("ring-match").onclick = () => {
  const diameter = $("ring-diameter").valueAsNumber;
  if (!Number.isFinite(diameter)) return;
  const target = LithoGeometry.ringClipScreenDiameter(diameter, $("ring-hole").valueAsNumber, $("ring-placement").value);
  if (Number.isFinite(target)) $("width").value = target;
  regenerate();
};
$("modular-circumference").addEventListener("input", event => {
  const circumference = event.target.valueAsNumber;
  $("width").value = Number.isFinite(circumference) ? (circumference / Math.PI).toFixed(1) : "";
  showPhoto();
  regenerate();
});
$("border-independent").addEventListener("input", () => {
  if ($("border-independent").checked && !individualBordersConfigured) {
    for (const edge of borderEdges) for (const measure of ["width", "rise"]) {
      $("border-" + edge + "-" + measure).value = $("border-" + measure).value;
    }
    individualBordersConfigured = true;
  }
  regenerate();
});
function editImage() {
  const photo = photos[activePhoto];
  if (!photo) return;
  for (const id of photoControls) photo[id] = $(id).valueAsNumber;
  photo.invert = $("invert").checked;
  updateImage(photo);
  showPhoto();
  regenerate();
}
for (const id of [...photoControls, "invert"]) $(id).addEventListener("input", editImage);
$("photo-fit").onchange = event => {
  const photo = photos[activePhoto];
  if (!photo) return;
  photo.fit = event.target.value;
  showPhoto();
  regenerate();
};
for (const [id, key] of [["photo-x", "positionX"], ["photo-y", "positionY"]]) {
  $(id).oninput = event => {
    const photo = photos[activePhoto];
    if (!photo) return;
    photo[key] = event.target.valueAsNumber;
    showPhoto();
    regenerate();
  };
}
$("rotate-image").onclick = () => {
  const photo = photos[activePhoto];
  photo.rotation = (photo.rotation + 1) % 4;
  editImage();
};
$("mirror-image").onclick = () => {
  const photo = photos[activePhoto];
  photo.mirrored = !photo.mirrored;
  editImage();
};
$("reset-image").onclick = () => {
  for (const id of photoControls) $(id).value = $(id).defaultValue;
  Object.assign(photos[activePhoto], { rotation: 0, mirrored: false, fit: undefined, positionX: 0, positionY: 0 });
  $("invert").checked = false;
  editImage();
};
for (const id of ["lamp-enabled", ...Object.values(mountControls)]) $(id).addEventListener("input", updateMount);
$("lamp-view").onclick = () => {
  Object.assign(camera, { ...initialCamera, pitch: -1.25 });
  redraw();
};
$("file").addEventListener("change", event => {
  importPhotos(Array.from(event.target.files));
  event.target.value = "";
});
const drop = $("drop");
drop.addEventListener("dragover", event => { event.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", event => {
  event.preventDefault();
  drop.classList.remove("over");
  importPhotos(Array.from(event.dataTransfer.files));
});
$("remove-photo").onclick = () => {
  pendingImports[activePhoto] = ++importVersion;
  photos[activePhoto] = undefined;
  renderSlots();
  regenerate();
};
function lighting(enabled) {
  backlight = enabled;
  $("lit").setAttribute("aria-pressed", String(enabled));
  $("solid").setAttribute("aria-pressed", String(!enabled));
  $("light").disabled = !enabled;
  redraw();
}
$("solid").onclick = () => lighting(false);
$("lit").onclick = () => lighting(true);
$("light").oninput = event => {
  $("light-value").textContent = event.target.value + " %";
  redraw();
};
function zoom(factor) {
  camera.zoom = Math.max(0.45, Math.min(2.4, camera.zoom * factor));
  redraw();
}
function rotate(yaw, pitch) {
  camera.yaw += yaw;
  camera.pitch = Math.max(-1.5, Math.min(1.5, camera.pitch + pitch));
  redraw();
}
$("closer").onclick = () => zoom(1.17);
$("farther").onclick = () => zoom(1 / 1.17);
$("home").onclick = () => { Object.assign(camera, initialCamera); redraw(); };
let drag;
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0 || drag) return;
  canvas.setPointerCapture(event.pointerId);
  drag = event;
});
canvas.addEventListener("pointermove", event => {
  if (drag?.pointerId !== event.pointerId) return;
  rotate((event.clientX - drag.clientX) * 0.009, (event.clientY - drag.clientY) * 0.009);
  drag = event;
});
canvas.addEventListener("lostpointercapture", () => { drag = null; });
canvas.addEventListener("wheel", event => { event.preventDefault(); zoom(Math.exp(-event.deltaY * 0.001)); }, { passive: false });
canvas.addEventListener("keydown", event => {
  const actions = {
    ArrowLeft: () => rotate(-0.1, 0), ArrowRight: () => rotate(0.1, 0),
    ArrowUp: () => rotate(0, -0.1), ArrowDown: () => rotate(0, 0.1),
    "+": () => zoom(1.17), "-": () => zoom(1 / 1.17)
  };
  if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
});
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function downloadMesh(object, name, label) {
  downloadBlob(new Blob([stl(object)], { type: "model/stl" }), name + ".stl");
  $("status").textContent = label + " · " + new Intl.NumberFormat("es").format(object.triangles.length / 3) + " triángulos";
}

function zipArchive(files) {
  const table = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });
  const encoder = new TextEncoder();
  const parts = [], central = [];
  let offset = 0, centralSize = 0;
  for (const [filename, data] of files) {
    const name = encoder.encode(filename);
    const contents = new Uint8Array(data);
    let crc = 0xffffffff;
    for (const byte of contents) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
    crc ^= 0xffffffff;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, contents.length, true);
    local.setUint32(22, contents.length, true);
    local.setUint16(26, name.length, true);
    parts.push(local.buffer, name, contents);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer).set(new Uint8Array(local.buffer, 4, 26), 6);
    entry.setUint32(42, offset, true);
    central.push(entry.buffer, name);
    centralSize += 46 + name.length;
    offset += 30 + name.length + contents.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
}

$("modular-export").onclick = () => {
  try {
    const options = settings();
    const plan = modularSettings(options);
    const buildPart = modularPartBuilder(options, plan);
    const files = [];
    const number = value => String(value + 1).padStart(2, "0");
    for (let row = 0; row < plan.rows; row++) {
      for (let column = 0; column < plan.sectors; column++) {
        const part = buildPart(column, row);
        files.push([`fila-${number(row)}-sector-${number(column)}.stl`, stl(part)]);
      }
    }
    if (plan.puzzle) {
      const height = plan.tab + 14;
      const coupon = { ...options, height, border: null, min: options.max };
      const short = { ...plan, rows: 1, rowHeight: height, arc: plan.tab + 12, rotation: 0 };
      files.push(["prueba-A.stl", stl(LithoGeometry.puzzlePiece(coupon, () => 1, short, 0, 0))]);
      files.push(["prueba-B.stl", stl(LithoGeometry.puzzlePiece(coupon, () => 1, short, 1, 0))]);
      if (plan.ring) files.push(["prueba-enganche-aro.stl", stl(ringTrial(options, plan))]);
    } else {
      files.push(["refuerzo-interior.stl", stl(LithoGeometry.modularClip(options, plan, plan.gap))]);
      files.push(["prueba-imprimir-dos.stl", stl(LithoGeometry.modularCoupon(options, plan))]);
    }
    const assembly = [
      `Pantalla de Ø ${options.width} mm interior por ${options.height} mm de alto.`,
      `${plan.sectors} sectores por fila, ${plan.rows} filas. Fila 01 = inferior.`,
      "Ordena los sectores por número alrededor de cada fila y junta el último con el primero.",
      ...(plan.puzzle ? [
        "Prueba primero los STL A y B. Acerca las piezas desde la dirección radial, como en un puzle plano. No fuerces el encaje.",
        "Revisa la holgura, el encaje a contraluz y los voladizos en el laminador antes de imprimir todos los sectores."
      ] : [
        "Imprime dos cupones y un refuerzo antes de imprimir la pantalla completa.",
        "Une los cantos a tope y pega los refuerzos por dentro, a caballo de las juntas."
      ]),
      ...(plan.ring ? [
        "Prueba el tramo con enganche sobre el aro metálico original, con la lámpara apagada y fría.",
        "Comprueba el peso y la fijación del conjunto antes de usar los clips como soporte."
      ] : ["Usa una base o estructura independiente que sostenga el portalámparas y el peso de la pantalla."])
    ].join("\n");
    files.push(["montaje.txt", new TextEncoder().encode(assembly)]);
    downloadBlob(zipArchive(files), `litum3d-modular-${options.width}mm.zip`);
    $("status").textContent = "ZIP de pantalla modular preparado";
  } catch (error) {
    $("status").textContent = error.message;
  }
};
$("ring-trial-export").onclick = () => {
  if (!visibleModularPlan?.ring) return;
  try {
    downloadMesh(ringTrial(settings(), visibleModularPlan), "litum3d-prueba-enganche-aro", "Prueba de enganche preparada");
  } catch (error) {
    $("status").textContent = error.message;
  }
};
function exportName() {
  const visible = photos.slice(0, panelCount()).filter(Boolean);
  if (visible.length > 1) return visible.length + "-fotos";
  return visible[0]?.label.replace(/\.[^.]+$/, "") || "litofania";
}
$("export").onclick = () => {
  try {
    downloadMesh(buildPhotoMesh(settings(), 380), `litum3d-${exportName()}-${shape}`, "Litofanía STL preparada");
  } catch (error) {
    $("status").textContent = error.message;
  }
};
$("lamp-export").onclick = () => {
  if (mountMesh) downloadMesh(mountMesh, `litum3d-soporte-${exportName()}-${shape}`, "Soporte STL preparado");
};
$("lamp-join").onclick = () => {
  try {
    const shade = settings();
    const options = mountSettings();
    const mount = LampMount.build(shade, options, true);
    const screen = buildPhotoMesh(shade, 380, mount.connection);
    const joined = LampMount.join(screen, mount);
    downloadMesh(joined, `litum3d-lampara-${exportName()}-${shape}`, "Pieza unida STL preparada");
  } catch (error) {
    $("status").textContent = error.message;
  }
};
canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  renderer = null;
  regenerate();
});
function startViewer() {
  try { renderer = createRenderer(); } catch (error) { console.error(error); }
}
canvas.addEventListener("webglcontextrestored", () => { startViewer(); regenerate(); });
new ResizeObserver(redraw).observe(canvas);
startViewer();
photos[0] = setImage(landscape(), "Montañas · Ejemplo");
chooseShape(shape);
refreshPresets();
