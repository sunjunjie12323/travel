// All coordinates are CSS pixels in the Leaflet viewport. Only the paper
// labels can move to make room. Geographic anchors stay at their LatLng.
export function pinLayout(width, height, anchors) {
  const small = width < 500
  const compact = width < 345 || height < 265
  const used = []
  // Keep labels away from the map controls, the scale and the credit line.
  const boxes = [
    [0, 0, width, small ? 51 : 55],
    [width - 56, height - 106, width, height],
    [0, height - 28, 91, height],
    [width / 2 - 65, height - 57, width / 2 + 65, height],
    [0, height - 18, width, height],
  ]
  function place(point, text, art, photo, previous) {
    const font = small ? 13 : 14
    const half = Math.ceil(
      Math.min(
        photo ? (small ? 116 : 170) : 135,
        Math.max(58, Array.from(text).length * font + (small ? 16 : 20)),
      ) / 2,
    )
    const tall = photo ? (small ? 75 : 85) : art && !compact ? (small ? 69 : 83) : 32
    const { x, y } = point
    const fits = (cx, bottom) => {
      const left = cx - half,
        right = cx + half,
        top = bottom - tall
      return (
        left >= 3 &&
        right <= width - 3 &&
        top >= 0 &&
        bottom <= height &&
        !boxes.some(([l, t, r, b]) => left < r + 4 && right > l - 4 && top < b + 4 && bottom > t - 4) &&
        !anchors.some((a) => a.x > left - 6 && a.x < right + 6 && a.y > top - 6 && a.y < bottom + 6)
      )
    }
    const reserve = (cx, bottom) => {
      used.push({ x: cx, y: bottom })
      boxes.push([cx - half, bottom - tall, cx + half, bottom])
      return { dx: cx - x, dy: bottom - y, compact: compact && !photo }
    }
    if (previous && fits(x + previous.dx, y + previous.dy))
      return reserve(x + previous.dx, y + previous.dy)
    if (fits(x, y - 9)) return reserve(x, y - 9)
    // Search close to the point, preferring a short vertical leader. Large
    // offsets for minor labels make dense maps harder to read.
    const reach = art || photo ? 145 : 47
    const neighbor = anchors.find(
      (a) => a !== point && Math.abs(a.x - x) < half * 2 && Math.abs(a.y - y) < tall * 0.7,
    )
    let best,
      cost = Infinity
    for (let dy = -reach; dy <= reach; dy += 6) {
      const bottom = y + dy
      if (bottom < tall + 54 || bottom > height - 18) continue
      for (let dx = -reach; dx <= reach; dx += 6) {
        const cross = neighbor && (x - neighbor.x) * dx < 0
        const distance = dx * dx + (dy + 9) * (dy + 9) + (cross ? 3600 : 0)
        if (distance >= cost || distance > reach * reach || !fits(x + dx, bottom)) continue
        best = { dx, dy }
        cost = distance
      }
    }
    return best ? reserve(x + best.dx, y + best.dy) : null
  }
  return { place, used }
}
