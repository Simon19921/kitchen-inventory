// Zooming on the food the AI asks about: which part of the photo to show, and where the food
// is inside it. Boxes come from the AI as [ymin, xmin, ymax, xmax] from 0 to 1000.

export type Box = [number, number, number, number]

/** A rectangle as fractions (0 to 1) of what contains it. */
export type Rect = { left: number; top: number; width: number; height: number }

/** The view's shape (width / height), wide enough to show the food with what is around it. */
export const ZOOM_ASPECT = 16 / 10

/**
 * The part of a `width` × `height` photo to show for `box`: the food with as much again around
 * it (at least 30% of the photo's width), in the ZOOM_ASPECT shape, inside the photo. Also where
 * the food is inside that part, to outline it.
 */
export function zoomOn(box: Box, width: number, height: number, aspect = ZOOM_ASPECT): { crop: Rect; food: Rect } {
  const [y0, x0, y1, x1] = box.map((v) => Math.min(1000, Math.max(0, v)) / 1000)
  const bx = x0 * width
  const by = y0 * height
  const bw = (x1 - x0) * width
  const bh = (y1 - y0) * height
  // Twice the food's size, in the view's shape.
  let w = Math.max(bw * 2, bh * 2 * aspect, width * 0.3)
  let h = w / aspect
  if (w > width) {
    w = width
    h = w / aspect
  }
  if (h > height) {
    h = height
    w = h * aspect
  }
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(max, 0))
  const x = clamp(bx + bw / 2 - w / 2, width - w)
  const y = clamp(by + bh / 2 - h / 2, height - h)
  return {
    crop: { left: x / width, top: y / height, width: w / width, height: h / height },
    food: { left: (bx - x) / w, top: (by - y) / h, width: bw / w, height: bh / h },
  }
}

/** The box as fractions of the whole photo, to outline it on the full view. */
export function boxRect(box: Box): Rect {
  const [y0, x0, y1, x1] = box.map((v) => Math.min(1000, Math.max(0, v)) / 1000)
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }
}
