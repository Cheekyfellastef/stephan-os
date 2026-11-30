// Drawing primitives used by the panel backdrop. Each test records text and images separately.
export function spatialBackdropContext() {
  const gradient = () => ({ addColorStop() {} });
  return {
    createLinearGradient: gradient, createRadialGradient: gradient,
    beginPath() {}, arc() {}, ellipse() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
  };
}
