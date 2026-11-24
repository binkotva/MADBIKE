-- Preserve the mineral grain and the vegetation beside the wheels. Inside the
-- polished going, a worn ochre/brown surface replaces the lichen and grass.
return function(pixel, depth)
  local pc = app.pixelColor
  if pc.rgbaA(pixel) < 135 or math.abs(depth) > 1.7 then return pixel end
  local r,g,b = pc.rgbaR(pixel), pc.rgbaG(pixel), pc.rgbaB(pixel)
  local green = math.min(1, math.max(0, (g - b - 9) / 23))
    * math.min(1, math.max(0, (g - r * .78) / 18))
  if green == 0 then return pixel end
  local t = math.min(1, (1.7 - math.abs(depth)) / .8) * green
  local value = .28 * r + .60 * g + .12 * b
  local function mix(c, target)
    return math.floor(math.min(255, c + (target - c) * t) + .5)
  end
  return pc.rgba(mix(r, 85 + .80 * value), mix(g, 71 + .73 * value),
    mix(b, 63 + .65 * value), pc.rgbaA(pixel))
end
