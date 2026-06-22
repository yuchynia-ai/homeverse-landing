export function createEditorState(candidates = []) {
  return { candidates: structuredClone(candidates), history: [], view: "overlay", sourceOpacity: 0.42, reviewComplete: false };
}

export function reduceEditor(state, action) {
  if (!action || action.type === "undo") return action?.type === "undo" && state.history.length ? state.history.at(-1) : state;
  let next = state;
  if (action.type === "confirm" && state.candidates.some((item) => item.id === action.id && !item.confirmed)) {
    next = { ...state, reviewComplete: false, candidates: state.candidates.map((item) => item.id === action.id ? { ...item, confirmed: true } : item) };
  }
  if (action.type === "delete" && state.candidates.some((item) => item.id === action.id)) {
    next = { ...state, reviewComplete: false, candidates: state.candidates.filter((item) => item.id !== action.id) };
  }
  if (action.type === "add" && action.candidate && !state.candidates.some((item) => item.id === action.candidate.id)) {
    next = { ...state, reviewComplete: false, candidates: [...state.candidates, structuredClone(action.candidate)] };
  }
  if (action.type === "complete-review" && editorReadiness(state).ready && !state.reviewComplete) next = { ...state, reviewComplete: true };
  if (action.type === "set-view" && action.view !== state.view) next = { ...state, view: action.view };
  if (action.type === "set-opacity" && Number.isFinite(action.value)) {
    const sourceOpacity = Math.max(0, Math.min(1, action.value));
    if (sourceOpacity !== state.sourceOpacity) next = { ...state, sourceOpacity };
  }
  if (next === state) return state;
  const previous = { ...state, history: state.history };
  return { ...next, history: [...state.history, previous] };
}

export function editorReadiness(state) {
  const unresolved = state.candidates.filter((item) => !item.confirmed);
  return { ready: unresolved.length === 0, unresolved };
}

export function restoreEditorState(model) {
  if (model.editorReview) {
    return {
      ...createEditorState(model.editorReview.candidates),
      reviewComplete: model.editorReview.reviewComplete,
      view: model.editorReview.view,
      sourceOpacity: model.editorReview.sourceOpacity,
    };
  }
  const candidates = [
    ...(model.walls || []).map((item) => ({ id: item.id, type: "wall", geometry: { a: item.a, b: item.b, thickness: item.thickness }, confirmed: item.confirmed === true })),
    ...(model.openings || []).map((item) => ({ id: item.id, type: item.type || "opening", geometry: { ...item, id: undefined, type: undefined, confirmed: undefined }, confirmed: item.confirmed === true })),
    ...(model.fixtures || []).map((item) => ({ id: item.id, type: "fixture", geometry: { ...item, id: undefined, confirmed: undefined }, confirmed: item.confirmed === true })),
  ];
  return { ...createEditorState(candidates), reviewComplete: false };
}
