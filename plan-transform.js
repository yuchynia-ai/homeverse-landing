const finitePositive = (value, name) => {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be finite and positive`);
  return value;
};

export function wallStrokeWidth({ thicknessMillimetres, pixelsPerMillimetre }) {
  const thickness = finitePositive(thicknessMillimetres, "thicknessMillimetres");
  const scale = finitePositive(pixelsPerMillimetre, "pixelsPerMillimetre");
  return thickness * scale;
}

export function createSourceSvgTransform(options) {
  const sourceWidth = finitePositive(options.sourceWidth, "sourceWidth");
  const sourceHeight = finitePositive(options.sourceHeight, "sourceHeight");
  const analysisWidth = finitePositive(options.analysisWidth, "analysisWidth");
  const analysisHeight = finitePositive(options.analysisHeight, "analysisHeight");
  const viewBoxWidth = finitePositive(options.viewBoxWidth, "viewBoxWidth");
  const viewBoxHeight = finitePositive(options.viewBoxHeight, "viewBoxHeight");
  const pixelsPerMillimetre = finitePositive(options.pixelsPerMillimetre, "pixelsPerMillimetre");
  const mode = String(options.preserveAspectRatio || "xMidYMid meet");
  const meet = !mode.includes("slice");
  const scale = meet
    ? Math.min(viewBoxWidth / analysisWidth, viewBoxHeight / analysisHeight)
    : Math.max(viewBoxWidth / analysisWidth, viewBoxHeight / analysisHeight);
  const renderedWidth = analysisWidth * scale;
  const renderedHeight = analysisHeight * scale;
  const offsetX = mode.includes("xMin") ? 0 : mode.includes("xMax") ? viewBoxWidth - renderedWidth : (viewBoxWidth - renderedWidth) / 2;
  const offsetY = mode.includes("YMin") ? 0 : mode.includes("YMax") ? viewBoxHeight - renderedHeight : (viewBoxHeight - renderedHeight) / 2;
  return Object.freeze({
    sourceWidth, sourceHeight, analysisWidth, analysisHeight, viewBoxWidth, viewBoxHeight,
    pixelsPerMillimetre, scale, offsetX, offsetY, preserveAspectRatio: mode,
    analysisToSvg: ({ x, y }) => ({ x: offsetX + x * scale, y: offsetY + y * scale }),
    svgToAnalysis: ({ x, y }) => ({ x: (x - offsetX) / scale, y: (y - offsetY) / scale }),
    analysisToSource: ({ x, y }) => ({ x: x * sourceWidth / analysisWidth, y: y * sourceHeight / analysisHeight }),
    sourceToAnalysis: ({ x, y }) => ({ x: x * analysisWidth / sourceWidth, y: y * analysisHeight / sourceHeight }),
    sourceToMillimetres: ({ x, y }) => ({
      x: x * analysisWidth / sourceWidth / pixelsPerMillimetre,
      y: y * analysisHeight / sourceHeight / pixelsPerMillimetre,
    }),
    millimetresToSource: ({ x, y }) => ({
      x: x * pixelsPerMillimetre * sourceWidth / analysisWidth,
      y: y * pixelsPerMillimetre * sourceHeight / analysisHeight,
    }),
  });
}
