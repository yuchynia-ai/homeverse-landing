import { calibrationFromReference, resolveCalibration, validateCalibration } from "./plan-calibration.js";
import { closedRoomFromWalls, createPlanModel, removeFurniture, roomPolygonFromDetection, upsertFurniture, validatePlanModel } from "./plan-model.js";
import { buildVectorCandidates } from "./plan-vectorizer.js";
import { createEditorState, editorReadiness, reduceEditor, restoreEditorState } from "./plan-editor-state.js";
import { renderFurnitureSymbol } from "./furniture-symbols.js";
import { furniturePolygon, polygonInside, polygonInteriorPoint, polygonsIntersect } from "./plan-geometry.js";
import { fixtureCollisionIssues, fixtureFootprint, mirrorLegacyFromV2, rotateItemKeepingCentre, selectFurnitureSymbol } from "./furniture-workflow.js";
import { loadPlanState, savePlanState } from "./plan-persistence.js";
import { createSourceSvgTransform, wallStrokeWidth } from "./plan-transform.js";
import { mutateFurniture, roomKeyForFurniture, roomTargetForKey } from "./plan-operations.js";
import { analyseRoomPlan } from "./plan-analysis.js";

const products = window.HOMEVERSE_PRODUCTS || [];
const productsById = new Map(products.map((product) => [product.id, product]));
const restoredPlanState = loadPlanState(localStorage, productsById);

const roomData = {
  living: {
    name: "Living room",
    width: 5.2,
    depth: 4.5,
    focus: { left: 2.7, top: 3.5, width: 59.5, height: 54 },
    productIds: ["34913", "35675", "5629", "35092"],
  },
  dining: {
    name: "Dining room",
    width: 3.8,
    depth: 3.2,
    focus: { left: 62.2, top: 3.5, width: 35.1, height: 36.2 },
    productIds: ["35544", "35606"],
  },
  bedroom: {
    name: "Main bedroom",
    width: 4,
    depth: 3.8,
    focus: { left: 62.2, top: 40.4, width: 35.1, height: 56 },
    productIds: ["21734", "35048"],
  },
};
const initialRoomData = JSON.parse(JSON.stringify(roomData));

const board = document.querySelector("#plan-board");
const layer = document.querySelector("#furniture-layer");
const roomFocus = document.querySelector("#room-focus");
const annotationLayer = document.querySelector("#measurement-layer");
const libraryList = document.querySelector("#library-list");
const selectedEmpty = document.querySelector("#selected-empty");
const selectedDetail = document.querySelector("#selected-detail");
const dimensionsDialog = document.querySelector("#dimensions-dialog");
const detectionDialog = document.querySelector("#detection-dialog");
const reportDialog = document.querySelector("#report-dialog");
const analysisCard = document.querySelector("#plan-analysis-card");
const furnitureBoard = document.querySelector("#furniture-board");

let activeRoom = "living";
let placements = legacyPlacementsFromModel(restoredPlanState.model);
let selectedUid = null;
let dragState = null;
let zoom = 1;
let uploadedPlanUrl = "";
let uploadedPlanFile = null;
let detectedRooms = [];
let analysisCanvas = null;
let calibration = { active: false, points: [], room: null };
let workflowState = "upload";
let model = restoredPlanState.model;
let editorState = restoreEditorState(model);
let referencePoints = [];
let selectedCandidateId = null;
let manualWallStart = null;
let extractedSegments = [];
let extractedLabels = [];
let detectedRoomsConfirmed = false;
let boardScope = "room";
let rotationDrag = null;

function rebuildExtractedCandidates() {
  if (model.calibration?.status !== "pass" || (!extractedSegments.length && !extractedLabels.length)) return;
  editorState = createEditorState(buildVectorCandidates({
    segments: extractedSegments,
    labels: extractedLabels,
    sourceTransform: model.sourceTransform,
  }));
  syncReviewedCandidates();
}

function setWorkflowState(name) {
  workflowState = name;
  document.body.dataset.workflow = name;
  evaluateWorkflowGate();
  document.querySelector("#calibration-instructions").textContent = name === "calibrate-primary"
    ? "Click both endpoints of a printed dimension, then enter its value and unit."
    : name === "calibrate-secondary"
      ? "Use a different printed dimension to verify the scale."
      : name === "review-vector"
        ? "Review orange candidates. Click two empty points to draw a missing wall."
        : name === "furnish"
          ? "Scale and geometry are verified. Add furniture in millimetres."
          : "Upload a floor plan to begin.";
}

function evaluateWorkflowGate() {
  const validation = validatePlanModel(model);
  document.querySelector("#workflow-blockers").innerHTML = validation.reasons
    .map((reason) => `<li>${reason}</li>`).join("");
  document.querySelector("#continue-to-furniture").disabled = !validation.valid;
  document.querySelector(".furniture-library").inert = !validation.valid;
  document.querySelector(".furniture-board-shell").inert = !validation.valid;
  ["#rotate-left", "#rotate-right", "#rotation-angle"].forEach((selector) => {
    document.querySelector(selector).disabled = !validation.valid;
  });
  return validation;
}

function commitReference(value, unit) {
  const [a, b] = referencePoints.slice(-2);
  if (!a || !b) throw new Error("Select two endpoints on the plan");
  const reference = calibrationFromReference({
    pixelLength: Math.hypot(b.x - a.x, b.y - a.y), value, unit,
  });
  const primary = model.calibration?.primary || reference;
  const result = resolveCalibration(model.calibration?.primary
    ? { primary, secondary: reference }
    : { primary, inferred: model.calibration?.inferred });
  if (model.calibration?.primary && result.status === "blocked") {
    model.calibration = { ...validateCalibration({ primary: reference }), primary: reference, secondary: null };
  } else {
    model.calibration = {
      ...result,
      primary,
      secondary: model.calibration?.primary ? reference : null,
    };
  }
  if (model.calibration.status === "pass") {
    const transform = currentSourceTransform(model.calibration.pixelsPerMillimetre);
    model.sourceTransform = {
      originX: 0, originY: 0, pixelsPerMillimetre: model.calibration.pixelsPerMillimetre,
      sourceWidth: transform.sourceWidth, sourceHeight: transform.sourceHeight,
      analysisWidth: transform.analysisWidth, analysisHeight: transform.analysisHeight,
      viewBoxWidth: transform.viewBoxWidth, viewBoxHeight: transform.viewBoxHeight,
      preserveAspectRatio: transform.preserveAspectRatio,
    };
    rebuildExtractedCandidates();
    if (detectedRoomsConfirmed) syncDetectedRoomsToModel();
  }
  referencePoints = [];
  document.querySelector("#calibration-result").textContent = model.calibration.status === "pass"
    ? `Scale verified (${model.calibration.pixelsPerMillimetre.toFixed(4)} px/mm).`
    : model.calibration.reasons.join(" ");
  setWorkflowState(model.calibration.status === "pass" ? "review-vector" : "calibrate-secondary");
  document.querySelector("#confirm-calibration-warning").hidden = model.calibration.status !== "warning";
  renderArchitecturalPlan(model, editorState);
}

function currentSourceTransform(pixelsPerMillimetre = model.calibration?.pixelsPerMillimetre || 1) {
  const canvas = document.querySelector("#plan-canvas");
  const viewBox = canvas.viewBox.baseVal;
  const analysisWidth = analysisCanvas?.width || model.sourceTransform?.analysisWidth || 900;
  const analysisHeight = analysisCanvas?.height || model.sourceTransform?.analysisHeight || 680;
  return createSourceSvgTransform({
    sourceWidth: analysisCanvas?.sourceWidth || model.sourceTransform?.sourceWidth || analysisWidth,
    sourceHeight: analysisCanvas?.sourceHeight || model.sourceTransform?.sourceHeight || analysisHeight,
    analysisWidth, analysisHeight, viewBoxWidth: viewBox.width, viewBoxHeight: viewBox.height,
    preserveAspectRatio: document.querySelector("#source-plan-layer").getAttribute("preserveAspectRatio"),
    pixelsPerMillimetre,
  });
}

function sourcePoint(event) {
  const canvas = document.querySelector("#plan-canvas");
  const rect = canvas.getBoundingClientRect();
  const viewBox = canvas.viewBox.baseVal;
  return currentSourceTransform().svgToAnalysis({
    x: (event.clientX - rect.left) / rect.width * viewBox.width,
    y: (event.clientY - rect.top) / rect.height * viewBox.height,
  });
}

function renderArchitecturalPlan(plan, state) {
  const source = document.querySelector("#source-plan-layer");
  source.style.display = state.view === "vector" ? "none" : "block";
  source.style.opacity = state.view === "source" ? "1" : String(state.sourceOpacity);
  const vectorLayer = document.querySelector("#vector-plan-layer");
  const sourceOnly = state.view === "source";
  vectorLayer.style.display = sourceOnly ? "none" : "block";
  document.querySelector("#fixture-layer").style.display = sourceOnly ? "none" : "block";
  document.querySelector("#furniture-layer").style.display = sourceOnly || workflowState !== "furnish" ? "none" : "block";
  document.querySelector("#measurement-layer").style.display = sourceOnly ? "none" : "block";
  const scale = plan.sourceTransform?.pixelsPerMillimetre || 1;
  const sourceTransform = currentSourceTransform(scale);
  const sourceLayerTransform = `translate(${sourceTransform.offsetX} ${sourceTransform.offsetY}) scale(${sourceTransform.scale})`;
  const candidateIds = new Set(state.candidates.map((candidate) => candidate.id));
  const wallMarkup = plan.walls.filter((wall) => !candidateIds.has(wall.id)).map((wall) => {
    const a = wall.a || wall.geometry?.a;
    const b = wall.b || wall.geometry?.b;
    const strokeWidth = wallStrokeWidth({ thicknessMillimetres: wall.thickness ?? wall.geometry?.thickness ?? 90, pixelsPerMillimetre: scale });
    return a && b
      ? `<line class="vector-wall confirmed" style="--wall-stroke:${strokeWidth}" x1="${a.x * scale}" y1="${a.y * scale}" x2="${b.x * scale}" y2="${b.y * scale}"/>`
      : "";
  }).join("");
  const roomMarkup = plan.rooms.map((room) => {
    const points = room.geometry?.points || room.points || room.polygon || [];
    return points.length ? `<polygon class="vector-room" points="${points.map((point) => `${point.x * scale},${point.y * scale}`).join(" ")}"/>` : "";
  }).join("");
  const openingMarkup = plan.openings.map((opening) => {
    const a = opening.a || opening.geometry?.a;
    const b = opening.b || opening.geometry?.b;
    const centre = opening.centre || opening.geometry?.centre;
    return a && b
      ? `<line class="vector-opening" x1="${a.x * scale}" y1="${a.y * scale}" x2="${b.x * scale}" y2="${b.y * scale}"/>`
      : centre ? `<circle class="vector-opening" cx="${centre.x * scale}" cy="${centre.y * scale}" r="7"/>` : "";
  }).join("");
  const candidateMarkup = state.candidates.map((item) => {
    const className = `vector-candidate ${item.confirmed ? "confirmed" : "unresolved"} ${selectedCandidateId === item.id ? "selected" : ""}`;
    if (item.geometry.a && item.geometry.b) {
      const strokeWidth = wallStrokeWidth({ thicknessMillimetres: item.geometry.thickness ?? 90, pixelsPerMillimetre: scale });
      const wallClassName = `vector-wall ${item.confirmed ? "confirmed" : "unresolved"} ${selectedCandidateId === item.id ? "selected" : ""}`;
      return `<line data-candidate-id="${escapeMarkup(item.id)}" class="${wallClassName}" style="--wall-stroke:${strokeWidth}" x1="${item.geometry.a.x * scale}" y1="${item.geometry.a.y * scale}" x2="${item.geometry.b.x * scale}" y2="${item.geometry.b.y * scale}"/>`;
    }
    const centre = item.geometry.centre || { x: 0, y: 0 };
    return `<circle data-candidate-id="${escapeMarkup(item.id)}" class="${className}" cx="${centre.x * scale}" cy="${centre.y * scale}" r="7"/>`;
  }).join("");
  vectorLayer.innerHTML = `<g transform="${sourceLayerTransform}">${wallMarkup + roomMarkup + openingMarkup + candidateMarkup}</g>`;
  document.querySelector("#fixture-layer").innerHTML = `<g transform="${sourceLayerTransform}">${plan.fixtures.map((fixture) => {
    const footprint = fixtureFootprint(fixture);
    return footprint.length >= 3
      ? `<polygon class="vector-fixture" points="${footprint.map((point) => `${point.x * scale},${point.y * scale}`).join(" ")}"/>`
      : "";
  }).join("")}</g>`;
  document.querySelectorAll("[data-plan-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.planView === state.view));
  });
  const readiness = editorReadiness(state);
  const completeReview = document.querySelector("#complete-vector-review");
  completeReview.disabled = workflowState !== "review-vector" || !readiness.ready || state.reviewComplete;
  completeReview.textContent = state.reviewComplete ? "Vector review complete" : "Complete vector review";
}

function syncReviewedCandidates() {
  if (!editorState.candidates.length && (model.walls.length || model.openings.length || model.fixtures.length)) {
    editorState = restoreEditorState(model);
  }
  const readiness = editorReadiness(editorState);
  model.candidatesReviewed = readiness.ready && editorState.reviewComplete;
  model.walls = editorState.candidates
    .filter((item) => item.type === "wall" && item.confirmed)
    .map((item) => ({ id: item.id, ...structuredClone(item.geometry), confirmed: true }));
  model.openings = editorState.candidates
    .filter((item) => ["door", "window"].includes(item.type) && item.confirmed)
    .map((item) => ({ id: item.id, type: item.type, ...structuredClone(item.geometry), confirmed: true }));
  model.fixtures = editorState.candidates
    .filter((item) => item.type === "fixture" && item.confirmed)
    .map((item) => ({ id: item.id, ...structuredClone(item.geometry), confirmed: true }));
  const closedRoom = closedRoomFromWalls(model.walls);
  if (closedRoom) model.rooms = [closedRoom];
  savePlan();
  setWorkflowState("review-vector");
  renderArchitecturalPlan(model, editorState);
}

function syncDetectedRoomsToModel() {
  if (model.calibration?.status !== "pass") return;
  const canvas = document.querySelector("#plan-canvas").viewBox.baseVal;
  model.rooms = detectedRooms.map((room, index) => ({
    id: `room-${index + 1}`,
    key: room.key,
    name: room.name,
    closed: true,
    confirmed: true,
    polygon: roomPolygonFromDetection({
      detected: room,
      pixelsPerMillimetre: model.sourceTransform.pixelsPerMillimetre,
      canvas,
    }),
  })).filter((room) => room.polygon.length >= 3);
  setWorkflowState("review-vector");
}

function syncFurniturePlacement(item) {
  if (!item) return;
  const { width, height } = document.querySelector("#plan-canvas").viewBox.baseVal;
  const index = placements.findIndex((legacy) => legacy.uid === item.id);
  const mirrored = mirrorLegacyFromV2(item, index >= 0 ? placements[index] : {}, {
    scale: drawingScale(), width, height,
  });
  if (index >= 0) placements[index] = mirrored;
  else placements.push(mirrored);
}

const productIdsByRoomType = {
  openliving: ["34913", "35675", "5629", "35092", "35544", "35606"],
  living: ["34913", "35675", "5629", "35092"],
  dining: ["35544", "35606"],
  bedroom: ["21734", "35048"],
  media: ["34913", "35675", "5629", "35092"],
  outdoor: ["35675", "5629"],
};

const roomMatchers = [
  {
    type: "openliving",
    regex: /\b(living|lounge|family)\b.*\b(dining|meals)\b|\b(dining|meals)\b.*\b(living|lounge|family)\b/i,
    label: "Living + dining",
  },
  { type: "media", regex: /\b(media|rumpus|theatre)\b/i, label: "Media room" },
  { type: "living", regex: /\b(living|lounge|family)\b/i, label: "Living room" },
  { type: "dining", regex: /\b(dining|meals)\b/i, label: "Dining room" },
  { type: "bedroom", regex: /\b(master\s*bed|main\s*bed|bedroom|bed\s*[1-9])\b/i, label: "Bedroom" },
  { type: "study", regex: /\b(study|office)\b/i, label: "Study" },
  { type: "outdoor", regex: /\b(alfresco|patio|balcony|terrace|deck)\b/i, label: "Outdoor" },
];

const knownPlanProfiles = [
  {
    test: /holmview/i,
    preview: "assets/holmview-floorplan-crop.png",
    aspectRatio: "1305 / 925",
    rooms: [
      {
        key: "openliving",
        type: "openliving",
        name: "Living / meals / family",
        width: 5.9,
        depth: 5.0,
        confidence: "medium",
        source: "Holmview plan dimensions + living area schedule",
        focus: { left: 18.8, top: 22.0, width: 36.6, height: 40.8 },
        polygon: "18.8,22.0 55.4,22.0 55.4,40.1 49.4,40.1 49.4,52.0 53.8,52.0 53.8,62.8 39.4,62.8 39.4,58.8 28.5,58.8 28.5,45.8 18.8,45.8",
        zones: [
          { label: "MEALS", left: 19.4, top: 23.4, width: 14.7, height: 19.5 },
          { label: "FAMILY", left: 34.2, top: 23.0, width: 18.4, height: 22.6 },
          { label: "KITCHEN", left: 29.2, top: 47.0, width: 19.4, height: 11.4 },
        ],
        fixtures: [
          { type: "bench", label: "ISLAND", left: 31.2, top: 40.0, width: 17.0, height: 5.4 },
          { type: "bench", label: "KITCHEN BENCH", left: 29.0, top: 52.8, width: 19.8, height: 4.4 },
          { type: "door", label: "hall door opening", left: 42.4, top: 57.8, width: 9.4, height: 6.8 },
        ],
      },
      {
        key: "media",
        type: "media",
        name: "Media room",
        width: 3.0,
        depth: 3.3,
        confidence: "high",
        source: "Printed dimension chain",
        focus: { left: 26, top: 2.5, width: 14.8, height: 20.5 },
        polygon: "26,2.5 40.8,2.5 40.8,22.8 26,22.8",
        fixtures: [
          { type: "door", label: "1200 media door opening", left: 25, top: 17, width: 8.4, height: 7 },
        ],
      },
      {
        key: "alfresco",
        type: "outdoor",
        name: "Alfresco",
        width: 4.7,
        depth: 3.2,
        confidence: "medium",
        source: "Printed alfresco label and dimension chain",
        focus: { left: 41, top: 2.5, width: 15, height: 21 },
        polygon: "41,2.5 56,2.5 56,23.5 41,23.5",
      },
      {
        key: "bedroom",
        type: "bedroom",
        name: "Main bedroom",
        width: 3.6,
        depth: 3.3,
        confidence: "medium",
        source: "Wall box scaled from printed dimension chain",
        focus: { left: 55, top: 23, width: 16.5, height: 21 },
        polygon: "55,23 71.5,23 71.5,44 55,44",
        fixtures: [
          { type: "robe", label: "WIR", left: 65.7, top: 35.5, width: 8.8, height: 9.2 },
          { type: "door", label: "bed 1 door swing", left: 68, top: 42.5, width: 5.8, height: 6.5 },
        ],
      },
      {
        key: "bedroom2",
        type: "bedroom",
        name: "Bedroom 2",
        width: 3.0,
        depth: 3.3,
        confidence: "medium",
        source: "Wall box scaled from printed dimension chain",
        focus: { left: 77, top: 17.5, width: 18.5, height: 22.5 },
        polygon: "77,17.5 95.5,17.5 95.5,35.8 84.5,35.8 84.5,40 77,40",
        fixtures: [
          { type: "robe", label: "ROBE", left: 75.5, top: 21.5, width: 4.2, height: 11.2 },
          { type: "door", label: "bed 2 door swing", left: 77, top: 36, width: 7.6, height: 6 },
        ],
      },
      {
        key: "bedroom3",
        type: "bedroom",
        name: "Bedroom 3",
        width: 3.0,
        depth: 3.6,
        confidence: "medium",
        source: "Wall box scaled from printed dimension chain",
        focus: { left: 54, top: 62, width: 18.5, height: 29 },
        polygon: "54,62 72.5,62 72.5,91 54,91",
        fixtures: [
          { type: "robe", label: "ROBE", left: 70.5, top: 68, width: 3.8, height: 11.8 },
          { type: "door", label: "bed 3 door swing", left: 53, top: 59, width: 7, height: 7 },
        ],
      },
      {
        key: "bedroom4",
        type: "bedroom",
        name: "Bedroom 4",
        width: 3.0,
        depth: 3.0,
        confidence: "medium",
        source: "Wall box scaled from printed dimension chain",
        focus: { left: 17.5, top: 64.5, width: 18, height: 26 },
        polygon: "17.5,64.5 35.5,64.5 35.5,90.5 17.5,90.5",
        fixtures: [
          { type: "robe", label: "ROBE", left: 17.5, top: 58, width: 10, height: 5.3 },
          { type: "door", label: "bed 4 door swing", left: 33, top: 59, width: 7.5, height: 7 },
        ],
      },
    ],
  },
];

function legacyPlacementsFromModel(plan) {
  return plan.furniture.map((item) => {
    const room = roomData[item.roomId] || roomData.living;
    const scale = plan.sourceTransform?.pixelsPerMillimetre || 900 / (room.width * 1000);
    return mirrorLegacyFromV2(item, {}, { scale, width: 900, height: 680 });
  });
}

function productById(id) {
  return products.find((product) => product.id === id);
}

function activeV2Room() {
  return model.rooms.find((room) => room.id === activeRoom || room.key === activeRoom || room.name === roomData[activeRoom]?.name)
    || model.rooms.find((room) => room.confirmed && room.closed);
}

function itemBelongsToRoom(item, roomKey) {
  const room = model.rooms.find((candidate) => candidate.id === item.roomId);
  return item.roomId === roomKey || room?.key === roomKey || room?.name === roomData[roomKey]?.name
    || (roomKey === activeRoom && room?.id === activeV2Room()?.id);
}

function parseDimensions(product) {
  const values = product.dimensions.match(/\d+/g)?.map(Number) || [1000, 800];
  return { width: values[0] || 1000, depth: values[1] || values[0] || 800 };
}

function defaultSize(product) {
  const size = parseDimensions(product);
  const room = roomData[activeRoom];
  return {
    w: Math.max(7, Math.min(30, (size.width / (room.width * 1000)) * room.focus.width)),
    h: Math.max(7, Math.min(24, (size.depth / (room.depth * 1000)) * room.focus.height)),
  };
}

function savePlan() {
  model.editorReview = {
    candidates: structuredClone(editorState.candidates),
    reviewComplete: editorState.reviewComplete,
    view: editorState.view,
    sourceOpacity: editorState.sourceOpacity,
  };
  savePlanState(localStorage, model);
  const saveState = document.querySelector("#save-state");
  saveState.innerHTML = "<i></i> Saving...";
  window.clearTimeout(savePlan.timer);
  savePlan.timer = window.setTimeout(() => {
    saveState.innerHTML = "<i></i> Saved";
  }, 450);
}

function saveRoomData() {
  localStorage.setItem("homeverseRooms", JSON.stringify(roomData));
}

function loadRoomData() {
  try {
    const saved = JSON.parse(localStorage.getItem("homeverseRooms") || "null");
    if (!saved || typeof saved !== "object") return;
    Object.keys(roomData).forEach((key) => delete roomData[key]);
    Object.assign(roomData, saved);
  } catch {
    localStorage.removeItem("homeverseRooms");
  }
}

function renderLibrary() {
  const room = roomData[activeRoom];
  const available = room.productIds.map(productById).filter(Boolean);
  libraryList.innerHTML = available.map((product) => `
    <article class="library-item">
      <img src="${product.image}" alt="">
      <div>
        <strong>${product.name}</strong>
        <small>${product.dimensions}</small>
      </div>
      <button type="button" data-add-product="${product.id}" aria-label="Add ${product.name}">+</button>
    </article>
  `).join("");
}

function escapeMarkup(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function furnitureCardMarkup({ product, item = null, quantity = 0, candidateRoom = null }) {
  const placed = Boolean(item);
  return `<article class="furniture-photo-card${item?.id === selectedUid ? " selected" : ""}"
    ${item ? `data-board-furniture-id="${escapeMarkup(item.id)}"` : `data-board-product-id="${escapeMarkup(product.id)}"${candidateRoom ? ` data-board-room-key="${escapeMarkup(candidateRoom.key)}" data-board-room-id="${escapeMarkup(candidateRoom.roomId)}"` : ""}`}
    tabindex="0" aria-label="${escapeMarkup(product.name)}">
    <img src="${escapeMarkup(product.image)}" alt="${escapeMarkup(product.name)}">
    <div><strong>${escapeMarkup(product.name)}</strong><small>${escapeMarkup(product.dimensions)}</small><small>${escapeMarkup(product.colour || "Colour not specified")}</small><small>Quantity: ${quantity || 1}</small></div>
    <span class="placement-state${placed ? "" : " unplaced"}">${placed ? "Placed" : "Candidate"}</span>
  </article>`;
}

function renderFurnitureBoard(scope = "room") {
  boardScope = scope === "home" ? "home" : "room";
  if (!furnitureBoard) return;
  syncLegacyPlacementsFromModel();
  document.querySelectorAll("[data-board-scope]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.boardScope === boardScope));
  });
  const roomEntries = boardScope === "room" ? [[activeRoom, roomData[activeRoom]]] : Object.entries(roomData);
  furnitureBoard.innerHTML = roomEntries.map(([roomId, room]) => {
    const candidateRoom = boardScope === "home" ? roomTargetForKey(model, roomId) : null;
    const placed = model.furniture.filter((item) => itemBelongsToRoom(item, roomId));
    const counts = placed.reduce((map, item) => map.set(item.productId, (map.get(item.productId) || 0) + 1), new Map());
    const placedCards = placed
      .map((item) => ({ item, product: productById(item.productId) }))
      .filter((entry) => entry.product)
      .map(({ item, product }) => furnitureCardMarkup({ product, item, quantity: counts.get(item.productId) }))
      .join("");
    const placedIds = new Set(placed.map((item) => item.productId));
    const candidateCards = (room.productIds || []).filter((id) => !placedIds.has(id)).map(productById).filter(Boolean)
      .map((product) => boardScope === "home" && !candidateRoom ? "" : furnitureCardMarkup({ product, quantity: 0, candidateRoom })).join("");
    return `<section class="furniture-board-group" data-board-room="${escapeMarkup(roomId)}"><h3>${escapeMarkup(room.name)}</h3>${placedCards}${candidateCards || (!placedCards ? "<small>No furniture candidates.</small>" : "")}</section>`;
  }).join("");
}

function scrollBoardCardIntoView(id) {
  furnitureBoard.querySelector(`[data-board-furniture-id="${CSS.escape(id)}"]`)
    ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function roomTabMarkup(key, room, index) {
  const count = placements.filter((item) => item.room === key).length;
  return `
    <button class="room-tab ${key === activeRoom ? "active" : ""}" type="button" data-room="${key}">
      <span class="room-number">${String(index + 1).padStart(2, "0")}</span>
      <span><strong>${room.name}</strong><small>${room.width.toFixed(1)} x ${room.depth.toFixed(1)}m</small></span>
      <i>${count}</i>
    </button>
  `;
}

function renderRoomTabs() {
  document.querySelector("#room-tabs").innerHTML = Object.entries(roomData)
    .map(([key, room], index) => roomTabMarkup(key, room, index))
    .join("");
}

function renderRoom() {
  const room = roomData[activeRoom];
  if (!room) {
    activeRoom = Object.keys(roomData)[0];
    return renderRoom();
  }
  document.querySelector("#workspace-room-title").textContent = `${room.width.toFixed(1)}m x ${room.depth.toFixed(1)}m`;
  document.querySelector(".workspace-toolbar .eyebrow").textContent = `${room.name.toUpperCase()} / FLOOR PLAN`;
  roomFocus.style.left = `${room.focus.left}%`;
  roomFocus.style.top = `${room.focus.top}%`;
  roomFocus.style.width = `${room.focus.width}%`;
  roomFocus.style.height = `${room.focus.height}%`;
  renderAnnotations();
  document.querySelector("#room-width").value = room.width;
  document.querySelector("#room-depth").value = room.depth;
  document.querySelector(".dimensions-dialog h2").textContent = `${room.name} dimensions`;

  renderRoomTabs();
  renderCalibrationControls();
  renderLibrary();
  renderFurnitureLayer();
  renderFurnitureBoard(boardScope);
}

function rectToPolygon(rect) {
  return `${rect.left},${rect.top} ${rect.left + rect.width},${rect.top} ${rect.left + rect.width},${rect.top + rect.height} ${rect.left},${rect.top + rect.height}`;
}

function rectCentre(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function pointsToPolygon(points) {
  return points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");
}

function focusFromPoints(points) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);
  return {
    left: Math.max(0, left),
    top: Math.max(0, top),
    width: Math.min(100 - left, right - left),
    height: Math.min(100 - top, bottom - top),
  };
}

function startCalibration() {
  calibration = { active: true, points: [], room: activeRoom };
  selectedUid = null;
  renderRoom();
}

function cancelCalibration() {
  calibration = { active: false, points: [], room: null };
  renderRoom();
}

function undoCalibrationPoint() {
  if (!calibration.active) return;
  calibration.points.pop();
  renderAnnotations();
  renderCalibrationControls();
}

function finishCalibration() {
  if (!calibration.active || calibration.points.length < 3) return;
  const room = roomData[calibration.room];
  room.polygon = pointsToPolygon(calibration.points);
  room.focus = focusFromPoints(calibration.points);
  calibration = { active: false, points: [], room: null };
  saveRoomData();
  renderRoom();
  savePlan();
}

function addCalibrationPoint(event) {
  if (!calibration.active || calibration.room !== activeRoom) return;
  if (event.target.closest("[data-placement]")) return;
  event.preventDefault();
  const point = pointerToPercent(event);
  calibration.points.push({
    x: Math.max(0, Math.min(100, point.x)),
    y: Math.max(0, Math.min(100, point.y)),
  });
  renderAnnotations();
  renderCalibrationControls();
}

function renderAnnotations() {
  const rooms = Object.entries(roomData).filter(([, room]) => room.polygon || room.fixtures || room.zones);
  const active = roomData[activeRoom];
  const activePoly = active?.polygon || (active?.focus ? rectToPolygon(active.focus) : "");
  const maskMarkup = activePoly
    ? `<path class="room-dim-mask" fill-rule="evenodd" d="M0,0 H100 V100 H0 Z M${activePoly.replaceAll(" ", " L")} Z"></path>`
    : "";
  const calibrationMarkup = calibration.active && calibration.room === activeRoom
    ? renderCalibrationMarkup()
    : "";
  annotationLayer.innerHTML = maskMarkup + rooms.map(([key, room]) => {
    const focusPoly = room.polygon || rectToPolygon(room.focus);
    const zoneMarkup = (room.zones || []).map((zone) => {
      return `
        <polygon class="room-shape" points="${rectToPolygon(zone)}"></polygon>
        <text class="annotation-label small" x="${zone.left + 1}" y="${zone.top + 3}">${zone.label}</text>
      `;
    }).join("");
    const fixtureMarkup = (room.fixtures || []).filter((fixture) => fixture.type !== "door").map((fixture) => {
      return `
        <polygon class="fixture-shape" points="${rectToPolygon(fixture)}"></polygon>
        <text class="annotation-label small" x="${fixture.left + 1}" y="${fixture.top + 3}">${fixture.label}</text>
      `;
    }).join("");
    return `
      <g data-annotation-room="${key}">
        <polygon class="room-shape ${key === activeRoom ? "active" : ""}" points="${focusPoly}"></polygon>
        ${key === activeRoom ? zoneMarkup + fixtureMarkup : fixtureMarkup}
      </g>
    `;
  }).join("") + calibrationMarkup;
}

function renderCalibrationMarkup() {
  const points = calibration.points;
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const pointMarkup = points.map((point, index) => `
    <g>
      <circle class="calibration-point" cx="${point.x}" cy="${point.y}" r="1.05"></circle>
      <text class="calibration-number" x="${point.x}" y="${point.y - 1.7}" text-anchor="middle">${index + 1}</text>
    </g>
  `).join("");
  return `
    ${points.length > 1 ? `<polyline class="calibration-line" points="${line}"></polyline>` : ""}
    ${points.length > 2 ? `<polygon class="calibration-preview" points="${line}"></polygon>` : ""}
    ${pointMarkup}
  `;
}

function renderCalibrationControls() {
  const active = calibration.active;
  const count = calibration.points.length;
  document.querySelector("#start-calibration").hidden = active;
  document.querySelector("#undo-calibration").hidden = !active || count === 0;
  document.querySelector("#finish-calibration").hidden = !active || count < 3;
  document.querySelector("#cancel-calibration").hidden = !active;
  document.querySelector("#calibration-help").textContent = active
    ? `${roomData[activeRoom].name}: click inner-wall corners clockwise. ${count} point${count === 1 ? "" : "s"} selected.`
    : "Click room corners along the inner wall line.";
  board.classList.toggle("calibrating", active);
}

function placementStyle(item) {
  return `left:${item.x}%;top:${item.y}%;width:${item.w}%;height:${item.h}%;transform:rotate(${item.rotation || 0}deg)`;
}

function polygonPoints(polygon) {
  return String(polygon || "")
    .trim()
    .split(/\s+/)
    .map((point) => point.split(",").map(Number))
    .filter((point) => point.length === 2 && point.every(Number.isFinite));
}

function pointInPolygon(point, polygon) {
  const points = polygonPoints(polygon);
  if (points.length < 3) return true;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersects = ((yi > point.y) !== (yj > point.y))
      && (point.x < ((xj - xi) * (point.y - yi)) / ((yj - yi) || .0001) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}

function itemRect(item) {
  return { left: item.x, top: item.y, width: item.w, height: item.h };
}

function rectsOverlap(a, b) {
  return a.left < b.left + b.width
    && a.left + a.width > b.left
    && a.top < b.top + b.height
    && a.top + a.height > b.top;
}

function placementIssues(item, room) {
  const rect = itemRect(item);
  const centre = rectCentre(rect);
  const issues = [];
  if (room.polygon && !pointInPolygon(centre, room.polygon)) {
    issues.push("outside selected room");
  }
  for (const fixture of room.fixtures || []) {
    if (rectsOverlap(rect, fixture)) {
      issues.push(`overlaps ${fixture.label.toLowerCase()}`);
    }
  }
  return issues;
}

function drawingScale() {
  return model.sourceTransform?.pixelsPerMillimetre || 900 / (roomData[activeRoom].width * 1000);
}

function syncLegacyPlacementsFromModel() {
  placements = legacyPlacementsFromModel(model);
}

function roomPolygonInMillimetres(roomId) {
  const scale = drawingScale();
  const detected = model.rooms.find((room) => room.id === roomId || room.key === roomId || room.name === roomData[roomId]?.name);
  const polygon = detected?.geometry?.points || detected?.polygon || detected?.points;
  if (Array.isArray(polygon) && polygon.length >= 3) return polygon;
  if (model.calibration?.status === "pass") return [];
  const legacy = roomData[roomId];
  if (!legacy) return [];
  const { width, height } = document.querySelector("#plan-canvas").viewBox.baseVal;
  const points = polygonPoints(legacy.polygon || rectToPolygon(legacy.focus));
  return points.map(([x, y]) => ({ x: x / 100 * width / scale, y: y / 100 * height / scale }));
}

function fixturePolygonsInMillimetres(roomId) {
  const scale = drawingScale();
  const { width, height } = document.querySelector("#plan-canvas").viewBox.baseVal;
  const legacy = (roomData[roomId]?.fixtures || []).filter((fixture) => fixture.type !== "door").map((fixture) => ({
    label: fixture.label,
    polygon: polygonPoints(rectToPolygon(fixture)).map(([x, y]) => ({ x: x / 100 * width / scale, y: y / 100 * height / scale })),
  }));
  return legacy;
}

function furnitureIssues(item) {
  const polygon = furniturePolygon(item);
  const issues = [];
  const roomPolygon = roomPolygonInMillimetres(item.roomId);
  if (roomPolygon.length >= 3 && !polygonInside(polygon, roomPolygon)) issues.push("Outside selected room");
  fixturePolygonsInMillimetres(item.roomId).forEach((fixture) => {
    if (polygonsIntersect(polygon, fixture.polygon)) issues.push(`Overlaps ${fixture.label}`);
  });
  issues.push(...fixtureCollisionIssues(item, model.fixtures));
  model.furniture.filter((other) => other.id !== item.id && other.roomId === item.roomId).forEach((other) => {
    if (polygonsIntersect(polygon, furniturePolygon(other))) {
      issues.push(`Overlaps ${productById(other.productId)?.name || "furniture"}`);
    }
  });
  return issues;
}

function selectionMarkup(item) {
  if (!item || item.id !== selectedUid) return "";
  const x = item.cx - item.width / 2;
  const y = item.cy - item.depth / 2;
  return `<g class="furniture-selection" transform="rotate(${item.rotation} ${item.cx} ${item.cy})">
    <rect class="selection-outline" x="${x}" y="${y}" width="${item.width}" height="${item.depth}"/>
    <line class="rotation-stem" x1="${item.cx}" y1="${y}" x2="${item.cx}" y2="${y - 260}"/>
    <circle class="rotation-handle" data-rotation-handle="${escapeMarkup(item.id)}" cx="${item.cx}" cy="${y - 310}" r="70"/>
    <line class="furniture-dimension" x1="${x}" y1="${y + item.depth + 100}" x2="${x + item.width}" y2="${y + item.depth + 100}"/>
  </g><text class="furniture-dimension-label" x="${item.cx}" y="${item.cy + item.depth / 2 + 185}" text-anchor="middle">${item.width} × ${item.depth} mm · ${item.rotation}°</text>`;
}

function renderFurnitureLayer() {
  syncLegacyPlacementsFromModel();
  const scale = drawingScale();
  const items = model.furniture.filter((item) => itemBelongsToRoom(item, activeRoom));
  items.forEach((item) => { item.issues = furnitureIssues(item); });
  const transform = currentSourceTransform(scale);
  const drawingTransform = `translate(${transform.offsetX} ${transform.offsetY}) scale(${transform.scale * scale})`;
  layer.innerHTML = `<g transform="${drawingTransform}">${items.map((item) => {
    const product = productById(item.productId);
    if (!product) return "";
    const markup = renderFurnitureSymbol({ product, item, selected: item.id === selectedUid });
    return item.issues.length ? markup.replace("furniture-symbol", "furniture-symbol has-issue") : markup;
  }).join("")}</g>`;
  annotationLayer.querySelector("[data-furniture-measurements]")?.remove();
  const selected = items.find((item) => item.id === selectedUid);
  annotationLayer.insertAdjacentHTML("beforeend", `<g data-furniture-measurements transform="${drawingTransform}">${selectionMarkup(selected)}</g>`);
  updateSelection();
  updateAnalysis();
}

function addFurniture(productId) {
  if (!validatePlanModel(model).valid) return;
  const product = productById(productId);
  if (!product) return;
  const room = roomData[activeRoom];
  const size = defaultSize(product);
  const roomCount = placements.filter((item) => item.room === activeRoom).length;
  const positions = [
    { x: room.focus.left + 5, y: room.focus.top + 6 },
    { x: room.focus.left + room.focus.width - size.w - 5, y: room.focus.top + 6 },
    { x: room.focus.left + 5, y: room.focus.top + room.focus.height - size.h - 5 },
    { x: room.focus.left + room.focus.width - size.w - 5, y: room.focus.top + room.focus.height - size.h - 5 },
    { x: room.focus.left + room.focus.width / 2 - size.w / 2, y: room.focus.top + room.focus.height / 2 - size.h / 2 },
  ];
  const preferred = positions.find((position) => {
    const testItem = { ...position, w: size.w, h: size.h };
    return placementIssues(testItem, room).length === 0;
  }) || positions[roomCount % positions.length];
  const item = {
    uid: `${productId}-${Date.now()}`,
    productId,
    room: activeRoom,
    x: Math.max(0, Math.min(100 - size.w, preferred.x + (roomCount % 2) * 2)),
    y: Math.max(0, Math.min(100 - size.h, preferred.y + (roomCount % 2) * 2)),
    w: size.w,
    h: size.h,
    rotation: 0,
  };
  placements.push(item);
  const roomPolygon = roomPolygonInMillimetres(activeRoom);
  const roomCentre = polygonInteriorPoint(roomPolygon);
  const dimensions = parseDimensions(product);
  const v2Room = activeV2Room();
  if (!v2Room) return;
  const mutation = mutateFurniture(model, { type: "add", item: {
    id: item.uid,
    productId,
    roomId: v2Room.id,
    cx: roomCentre.x,
    cy: roomCentre.y,
    ...dimensions,
    rotation: 0,
    issues: [],
  } });
  if (!mutation.ok) return;
  model = mutation.model;
  syncFurniturePlacement(model.furniture.find((value) => value.id === item.uid));
  selectedUid = item.uid;
  savePlan();
  renderRoom();
}

function addProduct(productId) { addFurniture(productId); }

function removeSelected() {
  if (!selectedUid) return;
  const mutation = mutateFurniture(model, { type: "remove", id: selectedUid });
  if (!mutation.ok) return;
  model = mutation.model;
  placements = placements.filter((item) => item.uid !== selectedUid);
  selectedUid = null;
  savePlan();
  renderRoom();
}

function rotatePlacement(uid, delta = 90) {
  const modelItem = model.furniture.find((value) => value.id === uid);
  if (modelItem) {
    rotateFurniture(uid, (modelItem.rotation || 0) + delta);
  }
}

function rotateSelected(delta) {
  if (selectedUid) rotatePlacement(selectedUid, delta);
}

function moveFurniture(id, centreMm) {
  const mutation = mutateFurniture(model, { type: "move", id, centre: centreMm });
  if (!mutation.ok) return;
  model = mutation.model;
  const item = model.furniture.find((value) => value.id === id);
  item.issues = furnitureIssues(item);
  syncFurniturePlacement(item);
  renderFurnitureLayer();
}

function rotateFurniture(id, angle) {
  const mutation = mutateFurniture(model, { type: "rotate", id, angle });
  if (!mutation.ok) return;
  model = mutation.model;
  const item = model.furniture.find((value) => value.id === id);
  item.issues = furnitureIssues(item);
  selectedUid = id;
  renderFurnitureLayer();
  savePlan();
  renderFurnitureBoard(boardScope);
}

function updateSelection() {
  const item = placements.find((placement) => placement.uid === selectedUid);
  const product = item && productById(item.productId);
  selectedEmpty.hidden = Boolean(product);
  selectedDetail.hidden = !product;
  if (!product) return;
  document.querySelector("#selected-image").src = product.image;
  document.querySelector("#selected-name").textContent = product.name;
  document.querySelector("#selected-size").textContent = product.dimensions;
  document.querySelector("#rotation-angle").value = item.rotation || 0;
}

function computeAnalysis() {
  const v2Room = activeV2Room();
  const v2Items = model.furniture.filter((item) => itemBelongsToRoom(item, activeRoom));
  v2Items.forEach((item) => { item.issues = furnitureIssues(item); });
  const analysis = analyseRoomPlan({ room: v2Room, furniture: v2Items, walls: model.walls, fixtures: model.fixtures });
  const items = analysis.items;
  const coverage = Math.round(analysis.coverage);
  const placementWarnings = analysis.placementWarnings.map((warning) => {
    const item = items.find((candidate) => candidate.id === warning.itemId);
    return { item, issue: warning.issue, product: productById(item?.productId) };
  });
  const sofa = items.find((item) => productById(item.productId)?.category === "Sofa");
  const dining = items.find((item) => productById(item.productId)?.category === "Dining Table");
  const bed = items.find((item) => productById(item.productId)?.category === "Bed");
  const walkway = analysis.nearestClearance === null ? null : Math.round(analysis.nearestClearance);

  let score = 95;
  score -= Math.max(0, coverage - 34) * 1.3;
  score -= placementWarnings.length * 12;
  if (!items.length) score = 58;
  score = Math.max(42, Math.min(98, Math.round(score)));

  const insights = [];
  if (!items.length) {
    insights.push(["warn", "Start with one anchor piece", "Add the bed, sofa or dining table first, then build around it."]);
  } else {
    insights.push([
      walkway > 0 ? "good" : "bad",
      "Nearest obstacle clearance",
      `${walkway}mm is the nearest geometric separation. It is not a circulation-path assessment.`,
    ]);
  }
  if (placementWarnings.length) {
    const first = placementWarnings[0];
    insights.unshift([
      "bad",
      "Fixed element conflict",
      `${first.product?.name || "This item"} ${first.issue}. Move it clear of doors, robes, linen/store or the kitchen island.`,
    ]);
  }
  if (coverage > 42) {
    insights.push(["warn", "The room is starting to feel full", "Remove one secondary piece or choose a smaller footprint."]);
  } else if (items.length) {
    insights.push(["good", "Furniture scale feels balanced", `${coverage}% floor coverage leaves useful visual breathing room.`]);
  }
  if (sofa) insights.push(["good", "Sofa proportion works", "Its width is suitable for this room and does not dominate the active zone."]);
  if (dining) insights.push(["warn", "Check chair pull-out space", "Keep approximately 900mm behind occupied dining chairs where people pass."]);
  if (bed) insights.push(["good", "Bedside access is practical", "Maintain at least 600mm on the usable sides of the bed."]);
  if (items.length > 4) insights.push(["warn", "Prioritise the anchor pieces", "Test the room with fewer accessories before committing to every item."]);

  return { items, coverage, walkway, score, insights, placementWarnings };
}

function updateAnalysis() {
  const result = computeAnalysis();
  const score = result.score;
  document.querySelector("#space-score").textContent = score;
  document.querySelector("#report-score-value").textContent = score;
  document.querySelector("#score-ring").style.background =
    `conic-gradient(var(--lime) 0 ${score}%, #dfe4df ${score}%)`;
  document.querySelector("#score-ring span").textContent = score >= 85 ? "Good" : score >= 70 ? "Review" : "Tight";
  document.querySelector("#walkway-value").textContent = result.walkway === null ? "—" : `${result.walkway}mm`;
  document.querySelector("#walkway-status").textContent = result.walkway === null ? "Not available" : "Nearest obstacle clearance";
  document.querySelector("#coverage-value").textContent = `${result.coverage}%`;
  document.querySelector("#item-count").textContent = `${result.items.length} item${result.items.length === 1 ? "" : "s"}`;
  document.querySelector("#room-budget").textContent = roomData[activeRoom].name;
  document.querySelector("#tv-value").textContent = activeRoom === "living" ? "2.8m" : "N/A";
  document.querySelector("#overall-title").textContent =
    score >= 85 ? "This layout works well." : score >= 70 ? "A few changes will help." : "This layout needs more space.";
  document.querySelector("#overall-copy").textContent =
    score >= 85
      ? "The furniture is proportioned well and no geometric conflicts are currently reported."
      : score >= 70
        ? "The anchor pieces fit, but one clearance or secondary item should be adjusted."
        : "The current arrangement restricts movement. Reduce the furniture footprint before purchasing.";

  document.querySelector("#insight-list").innerHTML = result.insights.map(([type, title, copy]) => `
    <div class="insight ${type}">
      <span>${type === "good" ? "✓" : type === "bad" ? "!" : "i"}</span>
      <div><strong>${title}</strong><small>${copy}</small></div>
    </div>
  `).join("");
  document.querySelector("#analysis-state").textContent = "Updated now";
  document.querySelector("#clearance-guide strong").textContent = result.walkway === null ? "Not available" : `${result.walkway}mm clear`;
  document.querySelector("#clearance-guide").style.opacity = result.walkway === null ? "0" : "1";
}

function pointerToPercent(event) {
  const rect = board.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * 100,
    y: ((event.clientY - rect.top) / rect.height) * 100,
  };
}

function pointerToMillimetres(event) {
  const svg = document.querySelector("#plan-canvas");
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const scale = drawingScale();
  const analysisPoint = currentSourceTransform(scale).svgToAnalysis(point);
  return { x: analysisPoint.x / scale, y: analysisPoint.y / scale };
}

function startDrag(event, element) {
  const id = element.dataset.furnitureId || element.dataset.placement;
  const item = model.furniture.find((value) => value.id === id);
  if (!item) return;
  const point = pointerToMillimetres(event);
  selectedUid = item.id;
  dragState = { uid: item.id, dx: point.x - item.cx, dy: point.y - item.cy };
  layer.setPointerCapture?.(event.pointerId);
  renderFurnitureLayer();
  renderFurnitureBoard(boardScope);
}

function moveDrag(event) {
  if (!dragState) return;
  const point = pointerToMillimetres(event);
  moveFurniture(dragState.uid, { x: point.x - dragState.dx, y: point.y - dragState.dy });
  document.querySelector("#analysis-state").textContent = "Analysing...";
}

function endDrag() {
  if (!dragState) return;
  syncFurniturePlacement(model.furniture.find((item) => item.id === dragState.uid));
  dragState = null;
  savePlan();
  renderFurnitureLayer();
  renderFurnitureBoard(boardScope);
}

function startRotationDrag(event, id) {
  const item = model.furniture.find((value) => value.id === id);
  if (!item) return;
  rotationDrag = { id };
  selectedUid = id;
  annotationLayer.setPointerCapture?.(event.pointerId);
  event.stopPropagation();
}

function moveRotationDrag(event) {
  if (!rotationDrag) return;
  const item = model.furniture.find((value) => value.id === rotationDrag.id);
  if (!item) return;
  const point = pointerToMillimetres(event);
  const angle = Math.atan2(point.y - item.cy, point.x - item.cx) * 180 / Math.PI + 90;
  rotateFurniture(item.id, Math.round(angle));
}

function setZoom(value) {
  zoom = Math.max(.65, Math.min(1.4, value));
  board.style.transform = `scale(${zoom})`;
  document.querySelector("#zoom-value").textContent = `${Math.round(zoom * 100)}%`;
}

function setAnalysisStatus(progress, title, copy, state = "loading") {
  analysisCard.hidden = false;
  document.querySelector("#analysis-progress-bar").style.width = `${Math.max(5, Math.min(100, progress))}%`;
  document.querySelector("#plan-analysis-title").textContent = title;
  document.querySelector("#plan-analysis-copy").textContent = copy;
  const spinner = document.querySelector("#analysis-spinner");
  spinner.className = `analysis-spinner${state === "done" ? " done" : state === "warning" ? " warning" : ""}`;
  document.querySelector("#review-detection").hidden = state === "loading";
}

function setPlanPreview(src, aspectRatio = "900 / 680", revokePrevious = false) {
  if (revokePrevious && uploadedPlanUrl) URL.revokeObjectURL(uploadedPlanUrl);
  uploadedPlanUrl = src;
  document.querySelector("#source-plan-layer").setAttribute("href", src);
  board.style.aspectRatio = aspectRatio;
  board.classList.add("has-upload");
}

function knownPlanProfileFor(file) {
  const name = `${file.name || ""} ${file.type || ""}`;
  return knownPlanProfiles.find((profile) => profile.test.test(name));
}

function applyKnownPlanProfile(profile) {
  setPlanPreview(profile.preview, profile.aspectRatio);
  detectedRooms = profile.rooms.map((room) => ({
    ...room,
    focus: { ...room.focus },
  }));
  setAnalysisStatus(
    100,
    `${detectedRooms.length} rooms detected from Holmview plan`,
    "Using the enlarged floor-plan crop and printed dimension chains. Review before placing furniture.",
    "done"
  );
  renderDetectionDialog();
}

function loadExternalScript(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error(`${globalName} took too long to load`)),
      20000
    );
    const existing = document.querySelector(`script[data-loader="${globalName}"]`);
    if (existing) {
      existing.addEventListener("load", () => {
        window.clearTimeout(timeout);
        resolve(window[globalName]);
      }, { once: true });
      existing.addEventListener("error", (error) => {
        window.clearTimeout(timeout);
        reject(error);
      }, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.loader = globalName;
    script.onload = () => {
      window.clearTimeout(timeout);
      resolve(window[globalName]);
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error(`Unable to load ${globalName}`));
    };
    document.head.appendChild(script);
  });
}

async function fileToCanvas(file) {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    setAnalysisStatus(12, "Opening builder PDF...", "Rendering the first floor-plan page for analysis.");
    const pdfjs = await import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
    const bytes = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const page = await pdf.getPage(1);
    const natural = page.getViewport({ scale: 1 });
    const scale = Math.min(4, 3200 / Math.max(natural.width, natural.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    canvas.sourceWidth = natural.width;
    canvas.sourceHeight = natural.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    return canvas;
  }

  const bitmap = await createImageBitmap(file);
  const maxSide = 3200;
  const scale = Math.min(2, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.sourceWidth = bitmap.width;
  canvas.sourceHeight = bitmap.height;
  canvas.getContext("2d", { willReadFrequently: true }).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

function collectBlockLines(blocks) {
  const lines = [];
  for (const block of blocks || []) {
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        if (line.text?.trim() && line.bbox) {
          lines.push({ text: line.text.trim(), bbox: line.bbox });
        }
      }
    }
  }
  return lines;
}

function linesFromTsv(tsv) {
  if (!tsv) return [];
  const groups = new Map();
  const rows = tsv.trim().split(/\r?\n/).slice(1);
  for (const row of rows) {
    const columns = row.split("\t");
    if (columns.length < 12 || columns[0] !== "5") continue;
    const text = columns.slice(11).join("\t").trim();
    if (!text) continue;
    const key = columns.slice(1, 5).join("-");
    const left = Number(columns[6]);
    const top = Number(columns[7]);
    const width = Number(columns[8]);
    const height = Number(columns[9]);
    if (![left, top, width, height].every(Number.isFinite)) continue;
    const group = groups.get(key) || {
      words: [],
      bbox: { x0: left, y0: top, x1: left + width, y1: top + height },
    };
    group.words.push(text);
    group.bbox.x0 = Math.min(group.bbox.x0, left);
    group.bbox.y0 = Math.min(group.bbox.y0, top);
    group.bbox.x1 = Math.max(group.bbox.x1, left + width);
    group.bbox.y1 = Math.max(group.bbox.y1, top + height);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    text: group.words.join(" "),
    bbox: group.bbox,
  }));
}

function extractOcrLines(data, canvas) {
  const blockLines = collectBlockLines(data.blocks);
  if (blockLines.length) return blockLines;
  const tsvLines = linesFromTsv(data.tsv);
  if (tsvLines.length) return tsvLines;
  return String(data.text || "")
    .split(/\r?\n/)
    .map((text, index) => ({
      text: text.trim(),
      bbox: {
        x0: canvas.width * .15,
        y0: 20 + index * 28,
        x1: canvas.width * .85,
        y1: 45 + index * 28,
      },
    }))
    .filter((line) => line.text);
}

function normaliseDimension(value, unit = "") {
  const number = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(number)) return null;
  const lowerUnit = unit.toLowerCase();
  if (lowerUnit.includes("cm")) return number / 100;
  if (lowerUnit.includes("mm") || number > 30) return number / 1000;
  return number;
}

function parseDimensionPair(text) {
  const clean = text.replace(/[\u00d7X]/g, "x").replace(/,/g, "").replace(/\s+/g, " ");
  const pair = clean.match(/(\d{1,5}(?:\.\d+)?)\s*(mm|cm|m)?\s*x\s*(\d{1,5}(?:\.\d+)?)\s*(mm|cm|m)?/i);
  if (!pair) return null;
  const width = normaliseDimension(pair[1], pair[2] || pair[4] || "");
  const depth = normaliseDimension(pair[3], pair[4] || pair[2] || "");
  if (!width || !depth || width < 1.5 || depth < 1.5 || width > 20 || depth > 20) return null;
  return [Math.round(width * 10) / 10, Math.round(depth * 10) / 10];
}

function bboxCentre(bbox) {
  return { x: (bbox.x0 + bbox.x1) / 2, y: (bbox.y0 + bbox.y1) / 2 };
}

function nearbyDimension(roomLine, lines) {
  const centre = bboxCentre(roomLine.bbox);
  const candidates = lines
    .map((line) => ({ line, dimensions: parseDimensionPair(line.text || "") }))
    .filter((item) => item.dimensions)
    .map((item) => {
      const point = bboxCentre(item.line.bbox);
      return { ...item, distance: Math.hypot(point.x - centre.x, point.y - centre.y) };
    })
    .sort((a, b) => a.distance - b.distance);
  return candidates[0] && candidates[0].distance < Math.max(220, roomLine.bbox.y1 - roomLine.bbox.y0 + 160)
    ? candidates[0]
    : null;
}

function grayscaleData(canvas) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const gray = new Uint8Array(canvas.width * canvas.height);
  for (let index = 0, pixel = 0; index < image.data.length; index += 4, pixel += 1) {
    gray[pixel] = (image.data[index] * .299) + (image.data[index + 1] * .587) + (image.data[index + 2] * .114);
  }
  return gray;
}

function lineDarkRatio(gray, width, height, axis, position, start, end) {
  let dark = 0;
  let total = 0;
  const from = Math.max(0, Math.floor(start));
  const to = Math.min(axis === "vertical" ? height : width, Math.ceil(end));
  for (let value = from; value < to; value += 2) {
    const x = axis === "vertical" ? position : value;
    const y = axis === "vertical" ? value : position;
    if (x >= 0 && x < width && y >= 0 && y < height) {
      dark += gray[y * width + x] < 105 ? 1 : 0;
      total += 1;
    }
  }
  return total ? dark / total : 0;
}

function nearestWall(gray, canvas, centre, axis, direction) {
  const dimension = axis === "vertical" ? canvas.width : canvas.height;
  const cross = axis === "vertical" ? centre.y : centre.x;
  const origin = axis === "vertical" ? centre.x : centre.y;
  const span = axis === "vertical" ? canvas.height : canvas.width;
  let best = null;
  for (let offset = 15; offset < dimension * .42; offset += 2) {
    const position = Math.round(origin + offset * direction);
    if (position < 2 || position >= dimension - 2) break;
    const ratios = [-1, 0, 1].map((delta) =>
      lineDarkRatio(gray, canvas.width, canvas.height, axis, position + delta, cross - span * .12, cross + span * .12)
    );
    const score = Math.max(...ratios);
    if (score > .34) {
      best = position;
      break;
    }
  }
  return best;
}

function detectRoomPixelBox(canvas, gray, bbox) {
  const centre = bboxCentre(bbox);
  const left = nearestWall(gray, canvas, centre, "vertical", -1);
  const right = nearestWall(gray, canvas, centre, "vertical", 1);
  const top = nearestWall(gray, canvas, centre, "horizontal", -1);
  const bottom = nearestWall(gray, canvas, centre, "horizontal", 1);
  if ([left, right, top, bottom].some((value) => value === null)) return null;
  if (right - left < 60 || bottom - top < 60) return null;
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

function boxWallSegments({ left, right, top, bottom }) {
  return [
    { a: { x: left, y: top }, b: { x: right, y: top } },
    { a: { x: right, y: top }, b: { x: right, y: bottom } },
    { a: { x: right, y: bottom }, b: { x: left, y: bottom } },
    { a: { x: left, y: bottom }, b: { x: left, y: top } },
  ];
}

function estimateDoorOpeningPixels(canvas, gray) {
  const candidates = [];
  const scanLine = (axis, fixed) => {
    const length = axis === "horizontal" ? canvas.width : canvas.height;
    const dark = [];
    for (let value = 0; value < length; value += 1) {
      const x = axis === "horizontal" ? value : fixed;
      const y = axis === "horizontal" ? fixed : value;
      dark.push(gray[y * canvas.width + x] < 105);
    }
    let start = null;
    for (let value = 1; value < length - 1; value += 1) {
      if (!dark[value] && dark[value - 1] && start === null) start = value;
      if (dark[value] && start !== null) {
        const gap = value - start;
        if (gap >= length * .018 && gap <= length * .13) candidates.push(gap);
        start = null;
      }
    }
  };
  for (let y = Math.floor(canvas.height * .12); y < canvas.height * .9; y += Math.max(12, Math.floor(canvas.height / 45))) {
    scanLine("horizontal", y);
  }
  for (let x = Math.floor(canvas.width * .12); x < canvas.width * .9; x += Math.max(12, Math.floor(canvas.width / 45))) {
    scanLine("vertical", x);
  }
  candidates.sort((a, b) => a - b);
  return candidates.length ? candidates[Math.floor(candidates.length * .42)] : null;
}

function uniqueRoomKey(type, index, existing) {
  const base = type === "bedroom" ? `bedroom${index || ""}` : type;
  let key = base;
  let suffix = 2;
  while (existing.has(key)) key = `${base}${suffix++}`;
  existing.add(key);
  return key;
}

function roomName(match, count) {
  if (match.type === "bedroom") return count === 1 ? "Main bedroom" : `Bedroom ${count}`;
  return match.label;
}

async function analyseFloorPlan(file) {
  extractedSegments = [];
  extractedLabels = [];
  setAnalysisStatus(7, "Preparing your floor plan...", "Improving contrast before reading room names and measurements.");
  const knownProfile = knownPlanProfileFor(file);
  if (knownProfile) {
    applyKnownPlanProfile(knownProfile);
    return;
  }
  analysisCanvas = await fileToCanvas(file);
  board.style.aspectRatio = `${analysisCanvas.width} / ${analysisCanvas.height}`;
  if (!file.type.startsWith("image/")) {
    setPlanPreview(analysisCanvas.toDataURL("image/png"), `${analysisCanvas.width} / ${analysisCanvas.height}`);
  }
  setAnalysisStatus(20, "Reading printed dimensions...", "Looking for measurements such as 5200 x 4500 and 5.2m x 4.5m.");

  let result;
  let worker;
  try {
    const Tesseract = await loadExternalScript(
      "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
      "Tesseract"
    );
    worker = await Tesseract.createWorker("eng", Tesseract.OEM.LSTM_ONLY, {
      logger(message) {
        if (message.status === "recognizing text") {
          setAnalysisStatus(
            25 + Math.round((message.progress || 0) * 55),
            "Reading room labels and dimensions...",
            `${Math.round((message.progress || 0) * 100)}% of plan text processed.`
          );
        }
      },
    });
    result = await worker.recognize(
      analysisCanvas,
      {
        tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      },
      { blocks: true, tsv: true }
    );
  } catch (error) {
    console.warn("Floor-plan OCR unavailable", error);
    detectedRooms = [];
    editorState = createEditorState([]);
    setAnalysisStatus(
      100,
      "Text recognition could not start",
      "Automatic extraction could not produce reliable geometry. Calibrate the source, then draw walls manually.",
      "warning"
    );
    setWorkflowState("calibrate-primary");
    return;
  } finally {
    if (worker) await worker.terminate();
  }

  setAnalysisStatus(84, "Mapping rooms to measurements...", "Matching each dimension string to the nearest room name.");
  const lines = extractOcrLines(result.data, analysisCanvas);
  const gray = grayscaleData(analysisCanvas);
  const doorPixels = estimateDoorOpeningPixels(analysisCanvas, gray);
  const pixelsPerMetre = doorPixels ? doorPixels / .82 : null;
  const rooms = [];
  const usedKeys = new Set();
  const typeCounts = {};

  for (const line of lines) {
    const match = roomMatchers.find((candidate) => candidate.regex.test(line.text || ""));
    if (!match) continue;
    typeCounts[match.type] = (typeCounts[match.type] || 0) + 1;
    const dimensions = parseDimensionPair(line.text || "") || nearbyDimension(line, lines)?.dimensions;
    const pixelBox = detectRoomPixelBox(analysisCanvas, gray, line.bbox);
    let width;
    let depth;
    let confidence;
    let source;

    if (dimensions) {
      [width, depth] = dimensions;
      confidence = "high";
      source = "Printed dimension label";
    } else if (pixelBox && pixelsPerMetre) {
      width = Math.round((pixelBox.width / pixelsPerMetre) * 10) / 10;
      depth = Math.round((pixelBox.height / pixelsPerMetre) * 10) / 10;
      const plausible = width >= 1.8 && depth >= 1.8 && width <= 15 && depth <= 15;
      if (!plausible) continue;
      confidence = "medium";
      source = "820mm door scale + detected walls";
    } else continue;

    const focus = pixelBox
      ? {
          left: (pixelBox.left / analysisCanvas.width) * 100,
          top: (pixelBox.top / analysisCanvas.height) * 100,
          width: (pixelBox.width / analysisCanvas.width) * 100,
          height: (pixelBox.height / analysisCanvas.height) * 100,
        }
      : { left: 10, top: 10, width: 36, height: 32 };
    rooms.push({
      key: uniqueRoomKey(match.type, typeCounts[match.type], usedKeys),
      type: match.type,
      name: roomName(match, typeCounts[match.type]),
      width,
      depth,
      confidence,
      source,
      focus,
      rawText: line.text.trim(),
      pixelBox,
    });
  }

  detectedRooms = rooms;
  if (!rooms.length) {
    editorState = createEditorState([]);
    setAnalysisStatus(100, "Automatic extraction could not produce reliable geometry", "Calibrate the source, then draw walls manually.", "warning");
    setWorkflowState("calibrate-primary");
    return;
  }
  extractedSegments = rooms.flatMap((room) => room.pixelBox ? boxWallSegments(room.pixelBox) : []);
  extractedLabels = lines.map((line) => ({
    text: line.text,
    bounds: {
      x: line.bbox.x0,
      y: line.bbox.y0,
      width: line.bbox.x1 - line.bbox.x0,
      height: line.bbox.y1 - line.bbox.y0,
    },
  }));
  rebuildExtractedCandidates();
  const directCount = detectedRooms.filter((room) => room.confidence === "high").length;
  setAnalysisStatus(
    100,
    `${detectedRooms.length} rooms detected`,
    directCount
      ? `${directCount} use printed dimensions. Review the remaining estimates.`
      : "Dimensions are estimated from plan scale. Review before continuing.",
    directCount ? "done" : "warning"
  );
  renderDetectionDialog();
}

function renderDetectionDialog() {
  const directCount = detectedRooms.filter((room) => room.confidence === "high").length;
  const doorCount = detectedRooms.filter((room) => room.source.includes("door")).length;
  document.querySelector("#calibration-summary").innerHTML = `
    <span>${directCount ? "DIMENSIONS FOUND" : "ESTIMATED SCALE"}</span>
    <strong>${directCount
      ? `${directCount} room${directCount === 1 ? "" : "s"} calibrated from printed measurements`
      : doorCount
        ? "820mm standard internal door used as scale reference"
        : "No reliable scale found - manual confirmation required"}</strong>
  `;
  document.querySelector("#detected-room-list").innerHTML = detectedRooms.map((room, index) => `
    <div class="detected-room-row" data-detected-index="${index}">
      <label class="room-type-field">
        <span>ROOM</span>
        <select data-detected-field="type">
          <option value="openliving" ${room.type === "openliving" ? "selected" : ""}>Living + dining</option>
          <option value="media" ${room.type === "media" ? "selected" : ""}>Media room</option>
          <option value="living" ${room.type === "living" ? "selected" : ""}>Living room</option>
          <option value="dining" ${room.type === "dining" ? "selected" : ""}>Dining room</option>
          <option value="bedroom" ${room.type === "bedroom" ? "selected" : ""}>Bedroom</option>
          <option value="study" ${room.type === "study" ? "selected" : ""}>Study</option>
          <option value="outdoor" ${room.type === "outdoor" ? "selected" : ""}>Outdoor</option>
        </select>
      </label>
      <label><span>WIDTH</span><input data-detected-field="width" type="number" min="1.5" max="20" step=".1" value="${room.width}"></label>
      <span class="dimension-times">&times;</span>
      <label><span>DEPTH</span><input data-detected-field="depth" type="number" min="1.5" max="20" step=".1" value="${room.depth}"></label>
      <div class="detection-evidence">
        <span class="confidence-badge confidence-${room.confidence}">${room.confidence}</span>
        <div>${room.source}</div>
      </div>
    </div>
  `).join("");
  if (!detectionDialog.open) detectionDialog.showModal();
}

function syncDetectionInputs() {
  document.querySelectorAll("[data-detected-index]").forEach((row) => {
    const index = Number(row.dataset.detectedIndex);
    detectedRooms[index].type = row.querySelector('[data-detected-field="type"]').value;
    detectedRooms[index].width = Number(row.querySelector('[data-detected-field="width"]').value);
    detectedRooms[index].depth = Number(row.querySelector('[data-detected-field="depth"]').value);
  });
}

function applyDetectedRooms() {
  syncDetectionInputs();
  const nextRooms = {};
  const used = new Set();
  const counts = {};
  detectedRooms.forEach((detected) => {
    if (!detected.width || !detected.depth) return;
    counts[detected.type] = (counts[detected.type] || 0) + 1;
    const key = uniqueRoomKey(detected.type, counts[detected.type], used);
    const matcher = roomMatchers.find((item) => item.type === detected.type);
    nextRooms[key] = {
      name: detected.name || roomName(matcher || { type: detected.type, label: detected.type }, counts[detected.type]),
      width: detected.width,
      depth: detected.depth,
      focus: detected.focus,
      polygon: detected.polygon,
      fixtures: detected.fixtures,
      zones: detected.zones,
      productIds: productIdsByRoomType[detected.type] || [],
      confidence: detected.confidence,
      dimensionSource: detected.source,
    };
  });
  if (!Object.keys(nextRooms).length) return;
  Object.keys(roomData).forEach((key) => delete roomData[key]);
  Object.assign(roomData, nextRooms);
  activeRoom = Object.keys(roomData)[0];
  placements = [];
  selectedUid = null;
  detectedRoomsConfirmed = true;
  syncDetectedRoomsToModel();
  saveRoomData();
  savePlan();
  detectionDialog.close();
  renderRoom();
}

async function handleFile(file) {
  if (!file) return;
  uploadedPlanFile = file;
  const card = document.querySelector("#upload-card");
  const copy = card.querySelector("small");
  card.classList.add("uploaded");
  copy.textContent = file.name;

  if (uploadedPlanUrl?.startsWith("blob:")) URL.revokeObjectURL(uploadedPlanUrl);
  if (file.type.startsWith("image/")) {
    uploadedPlanUrl = URL.createObjectURL(file);
    document.querySelector("#source-plan-layer").setAttribute("href", uploadedPlanUrl);
    board.classList.add("has-upload");
  } else {
    board.classList.remove("has-upload");
    copy.textContent = `${file.name} - reading first page`;
  }

  document.querySelector("#analysis-state").textContent = "Reading plan...";
  model = createPlanModel();
  editorState = createEditorState();
  extractedSegments = [];
  extractedLabels = [];
  detectedRoomsConfirmed = false;
  referencePoints = [];
  setWorkflowState("calibrate-primary");
  analyseFloorPlan(file).catch((error) => {
    console.error(error);
    detectedRooms = [];
    editorState = createEditorState([]);
    setAnalysisStatus(100, "Automatic extraction could not produce reliable geometry", "Calibrate the source, then draw walls manually.", "warning");
    setWorkflowState("calibrate-primary");
  });
}

function showReport() {
  const result = computeAnalysis();
  document.querySelector("#report-summary").innerHTML = result.insights.slice(0, 4)
    .map((insight) => `<p><strong>${insight[1]}.</strong> ${insight[2]}</p>`).join("");
  reportDialog.showModal();
}

libraryList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add-product]");
  if (button) addProduct(button.dataset.addProduct);
});

document.querySelector("#room-tabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-room]");
  if (!button) return;
  if (calibration.active) cancelCalibration();
  activeRoom = button.dataset.room;
  selectedUid = null;
  renderRoom();
});

layer.addEventListener("pointerdown", (event) => {
  if (calibration.active) return;
  const element = event.target.closest("[data-furniture-id]");
  if (element) {
    selectFurnitureSymbol(element.dataset.furnitureId, {
      select: (id) => { selectedUid = id; },
      scroll: scrollBoardCardIntoView,
    });
    startDrag(event, element);
  }
});
layer.addEventListener("pointermove", moveDrag);
layer.addEventListener("pointerup", endDrag);
layer.addEventListener("pointercancel", endDrag);
layer.addEventListener("dblclick", (event) => {
  const element = event.target.closest("[data-furniture-id]");
  if (element) rotatePlacement(element.dataset.furnitureId);
});
layer.addEventListener("click", (event) => {
  if (calibration.active) return;
  const element = event.target.closest("[data-furniture-id]");
  if (!element || dragState) return;
  selectedUid = element.dataset.furnitureId;
  renderFurnitureLayer();
  renderFurnitureBoard(boardScope);
  scrollBoardCardIntoView(selectedUid);
});
annotationLayer.addEventListener("pointerdown", (event) => {
  const handle = event.target.closest("[data-rotation-handle]");
  if (handle) startRotationDrag(event, handle.dataset.rotationHandle);
});
annotationLayer.addEventListener("pointermove", moveRotationDrag);
annotationLayer.addEventListener("pointerup", () => { rotationDrag = null; savePlan(); });
annotationLayer.addEventListener("pointercancel", () => { rotationDrag = null; });
document.querySelector(".board-scope").addEventListener("click", (event) => {
  const button = event.target.closest("[data-board-scope]");
  if (button) renderFurnitureBoard(button.dataset.boardScope);
});
furnitureBoard.addEventListener("click", (event) => {
  const card = event.target.closest(".furniture-photo-card");
  if (!card) return;
  if (card.dataset.boardFurnitureId) {
    selectedUid = card.dataset.boardFurnitureId;
    const item = model.furniture.find((value) => value.id === selectedUid);
    const targetRoomKey = roomKeyForFurniture(model, selectedUid);
    if (item && boardScope === "home" && targetRoomKey && targetRoomKey !== activeRoom) {
      activeRoom = targetRoomKey;
      renderRoom();
    } else {
      renderFurnitureLayer();
      renderFurnitureBoard(boardScope);
    }
  } else if (card.dataset.boardProductId) {
    if (boardScope === "home") {
      const target = roomTargetForKey(model, card.dataset.boardRoomKey);
      if (!target || target.roomId !== card.dataset.boardRoomId) return;
      activeRoom = target.key;
    }
    addFurniture(card.dataset.boardProductId);
  }
});
board.addEventListener("click", addCalibrationPoint);
document.querySelector("#plan-canvas").addEventListener("click", (event) => {
  if (!uploadedPlanUrl || calibration.active) return;
  const candidate = event.target.closest("[data-candidate-id]");
  if (candidate) {
    selectedCandidateId = candidate.dataset.candidateId;
    renderArchitecturalPlan(model, editorState);
    return;
  }
  const point = sourcePoint(event);
  if (workflowState === "calibrate-primary" || workflowState === "calibrate-secondary") {
    referencePoints = [...referencePoints.slice(-1), point];
    document.querySelector("#calibration-result").textContent = referencePoints.length === 2
      ? "Reference selected. Enter its printed length."
      : "First endpoint selected.";
    return;
  }
  if (workflowState === "review-vector" && model.sourceTransform) {
    if (!manualWallStart) {
      manualWallStart = point;
      document.querySelector("#calibration-result").textContent = "Wall start selected. Click its endpoint.";
      return;
    }
    const scale = model.sourceTransform.pixelsPerMillimetre;
    const next = {
      id: `wall-manual-${Date.now()}`,
      type: "wall",
      geometry: {
        a: { x: manualWallStart.x / scale, y: manualWallStart.y / scale },
        b: { x: point.x / scale, y: point.y / scale },
        thickness: 90,
      },
      confidence: "manual",
      confirmed: false,
    };
    editorState = reduceEditor(editorState, { type: "add", candidate: next });
    manualWallStart = null;
    document.querySelector("#calibration-result").textContent = "Manual wall added. Confirm or delete the orange candidate.";
    syncReviewedCandidates();
  }
});

document.querySelector("#save-reference").addEventListener("click", () => {
  try {
    commitReference(
      document.querySelector("#calibration-value").value,
      document.querySelector("#calibration-unit").value,
    );
  } catch (error) {
    document.querySelector("#calibration-result").textContent = error.message;
  }
});
document.querySelector("#confirm-calibration-warning").addEventListener("click", () => {
  if (model.calibration?.status !== "warning") return;
  const confirmed = resolveCalibration({
    primary: model.calibration.primary,
    secondary: model.calibration.secondary,
    inferred: model.calibration.inferred,
    warningConfirmed: true,
  });
  if (confirmed.status !== "pass") return;
  model.calibration = { ...model.calibration, ...confirmed };
  const transform = currentSourceTransform(confirmed.pixelsPerMillimetre);
  model.sourceTransform = {
    originX: 0, originY: 0, pixelsPerMillimetre: confirmed.pixelsPerMillimetre,
    sourceWidth: transform.sourceWidth, sourceHeight: transform.sourceHeight,
    analysisWidth: transform.analysisWidth, analysisHeight: transform.analysisHeight,
    viewBoxWidth: transform.viewBoxWidth, viewBoxHeight: transform.viewBoxHeight,
    preserveAspectRatio: transform.preserveAspectRatio,
  };
  document.querySelector("#confirm-calibration-warning").hidden = true;
  document.querySelector("#calibration-result").textContent = `Scale warning confirmed (${confirmed.pixelsPerMillimetre.toFixed(4)} px/mm).`;
  rebuildExtractedCandidates();
  setWorkflowState("review-vector");
  savePlan();
  renderArchitecturalPlan(model, editorState);
});
document.querySelectorAll("[data-plan-view]").forEach((button) => {
  button.addEventListener("click", () => {
    editorState = reduceEditor(editorState, { type: "set-view", view: button.dataset.planView });
    savePlan();
    renderArchitecturalPlan(model, editorState);
  });
});
document.querySelector("#source-opacity").addEventListener("input", (event) => {
  editorState = reduceEditor(editorState, { type: "set-opacity", value: Number(event.target.value) });
  savePlan();
  renderArchitecturalPlan(model, editorState);
});
document.querySelector("#confirm-candidate").addEventListener("click", () => {
  if (!selectedCandidateId) return;
  editorState = reduceEditor(editorState, { type: "confirm", id: selectedCandidateId });
  syncReviewedCandidates();
});
document.querySelector("#delete-candidate").addEventListener("click", () => {
  if (!selectedCandidateId) return;
  editorState = reduceEditor(editorState, { type: "delete", id: selectedCandidateId });
  selectedCandidateId = null;
  syncReviewedCandidates();
});
document.querySelector("#undo-vector-edit").addEventListener("click", () => {
  editorState = reduceEditor(editorState, { type: "undo" });
  syncReviewedCandidates();
});
document.querySelector("#complete-vector-review").addEventListener("click", () => {
  if (!editorReadiness(editorState).ready) return;
  editorState = reduceEditor(editorState, { type: "complete-review" });
  syncReviewedCandidates();
  evaluateWorkflowGate();
});
document.querySelector("#continue-to-furniture").addEventListener("click", () => {
  if (!validatePlanModel(model).valid) return;
  setWorkflowState("furnish");
  renderArchitecturalPlan(model, editorState);
});

document.addEventListener("keydown", (event) => {
  if ((event.key === "Delete" || event.key === "Backspace") && selectedUid && !event.target.matches("input")) {
    removeSelected();
  }
});

document.querySelector("#remove-selected").addEventListener("click", removeSelected);
document.querySelector("#rotate-left").addEventListener("click", () => rotateSelected(-90));
document.querySelector("#rotate-right").addEventListener("click", () => rotateSelected(90));
document.querySelector("#rotation-angle").addEventListener("change", (event) => {
  if (selectedUid) rotateFurniture(selectedUid, event.target.value);
});
document.querySelector("#start-calibration").addEventListener("click", startCalibration);
document.querySelector("#undo-calibration").addEventListener("click", undoCalibrationPoint);
document.querySelector("#finish-calibration").addEventListener("click", finishCalibration);
document.querySelector("#cancel-calibration").addEventListener("click", cancelCalibration);
document.querySelector("#upload-trigger").addEventListener("click", () => document.querySelector("#floorplan-file").click());
document.querySelector("#floorplan-file").addEventListener("change", (event) => handleFile(event.target.files[0]));
document.querySelector("#review-detection").addEventListener("click", renderDetectionDialog);
document.querySelector("#close-detection").addEventListener("click", () => detectionDialog.close());
document.querySelector("#apply-detection").addEventListener("click", applyDetectedRooms);
document.querySelector("#rescan-plan").addEventListener("click", () => {
  detectionDialog.close();
  if (uploadedPlanFile) analyseFloorPlan(uploadedPlanFile);
});
document.querySelector("#edit-dimensions").addEventListener("click", () => dimensionsDialog.showModal());
document.querySelector("#save-dimensions").addEventListener("click", (event) => {
  event.preventDefault();
  const width = Number(document.querySelector("#room-width").value);
  const depth = Number(document.querySelector("#room-depth").value);
  if (width >= 2 && depth >= 2) {
    roomData[activeRoom].width = width;
    roomData[activeRoom].depth = depth;
    dimensionsDialog.close();
    renderRoom();
  }
});

document.querySelector("#zoom-in").addEventListener("click", () => setZoom(zoom + .1));
document.querySelector("#zoom-out").addEventListener("click", () => setZoom(zoom - .1));
document.querySelector("#fit-view").addEventListener("click", () => setZoom(1));
document.querySelector("#report-button").addEventListener("click", showReport);
document.querySelector("#close-report").addEventListener("click", () => reportDialog.close());
document.querySelector("#download-summary").addEventListener("click", () => {
  const result = computeAnalysis();
  const text = [
    `HomeVerse ${roomData[activeRoom].name} summary`,
    `Space score: ${result.score}/100`,
    `Nearest obstacle clearance: ${result.walkway === null ? "Not available" : `${result.walkway}mm`} (not a circulation-path assessment)`,
    `Floor coverage: ${result.coverage}%`,
    "",
    ...result.insights.map((insight) => `- ${insight[1]}: ${insight[2]}`),
  ].join("\n");
  const blob = new Blob([text], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `HomeVerse-${activeRoom}-summary.txt`;
  link.click();
  URL.revokeObjectURL(url);
});

document.querySelector("#reset-plan").addEventListener("click", () => {
  placements = [];
  selectedUid = null;
  activeRoom = "living";
  Object.keys(roomData).forEach((key) => delete roomData[key]);
  Object.assign(roomData, JSON.parse(JSON.stringify(initialRoomData)));
  localStorage.removeItem("homeversePlan");
  localStorage.removeItem("homeversePlanV2");
  localStorage.removeItem("homeverseRooms");
  board.classList.remove("has-upload");
  board.style.aspectRatio = "900 / 680";
  analysisCard.hidden = true;
  detectedRooms = [];
  uploadedPlanFile = null;
  analysisCanvas = null;
  model = createPlanModel();
  editorState = createEditorState();
  extractedSegments = [];
  extractedLabels = [];
  detectedRoomsConfirmed = false;
  document.querySelector("#upload-card").classList.remove("uploaded");
  document.querySelector("#upload-card small").textContent = "PDF, JPG or PNG up to 15MB";
  renderRoom();
  setWorkflowState("upload");
  renderArchitecturalPlan(model, editorState);
});

loadRoomData();
restoredPlanState.retainedProductIds.forEach((id) => {
  if (!Object.values(roomData).some((room) => room.productIds.includes(id))) {
    roomData.living.productIds.push(id);
  }
});
const migrationNotice = document.querySelector("#migration-notice");
migrationNotice.hidden = !restoredPlanState.migrated && !restoredPlanState.recoveryNotice;
if (restoredPlanState.recoveryNotice) {
  migrationNotice.textContent = restoredPlanState.recoveryNotice;
} else if (restoredPlanState.migrated) {
  migrationNotice.textContent = restoredPlanState.retainedProductIds.length
    ? "The planner now uses verified real-world scale. Your furniture shortlist was kept, but old positions must be placed again."
    : "The planner now uses verified real-world scale. Your old layout could not be migrated, and no current products were available to keep.";
}
renderRoom();
const restoredWorkflow = validatePlanModel(model).valid
  ? "furnish"
  : model.sourceTransform ? "review-vector" : "upload";
setWorkflowState(restoredWorkflow);
renderArchitecturalPlan(model, editorState);
