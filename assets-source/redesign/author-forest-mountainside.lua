-- Course 01. Register the whole painted rock spur to the wheel contact line.
-- Coordinates below are in game units, with positive Y uphill.
local points={{-95,34},{-76.25,33.25},{-68,29.5},{-62.25,22.75},{-59.75,16.25},{-55.25,10.5},{-50.25,5.75},{-44,3},{-27,1.5},{-16,1.5},{-12.5,2.25},{-9,1.25},{-1.5,-2},{9.75,-7.75},{20.25,-10},{27,-10.5},{30.25,-9.5},{34.25,-7.5},{37.25,-11.5},{41,-9.25},{48.25,-11.25},{54,-13},{61,-13.75},{67.5,-13.75},{73.25,-11.75},{78,-8.75},{82,-5.75},{85.5,-3},{90.5,-.25},{95.25,1.5},{101.5,1.75},{110,1},{115.5,.75},{120.75,2.5},{125.5,6}}
local W,H,P,L,T=2460,1560,6,-140,60

local root = 'assets-source/redesign/'
local original = app.open(root .. 'terrain-sources/opening-granite-spur.png')
local plate = Image(original.spec)
plate:drawSprite(original, 1)
original:close()

local s = Sprite(W, H, ColorMode.RGB)
local field = s.layers[1]
field.name = '01 Registered granite, grass and upper shelf'
local bedrock = s.cels[1].image
local function paintLayer(name)
  local layer = s:newLayer()
  layer.name = name
  return s:newCel(layer, 1, Image(s.spec)).image
end
local minerals = paintLayer('02 Warm light on exposed shelf stone')
local shadows = paintLayer('03 Cool reflected light in joints and gullies')

local function interpolate(knots, x)
  if x <= knots[1][1] then return knots[1][2] end
  for i = 2, #knots do
    local a, b = knots[i - 1], knots[i]
    if x <= b[1] then
      return a[2] + (b[2] - a[2]) * (x - a[1]) / (b[1] - a[1])
    end
  end
  return knots[#knots][2]
end

-- The scenery runs past both camera limits. The rise beyond the flag ends
-- in a broad knuckle and recedes into the valley behind the finish.
local wing = {{-140,39},{-112,36},{-95,34},{125.5,6},{128.5,6.8},
              {131.5,6.5},{137,5.2},{148,3.7},{168,1.4},{210,-3.6},{270,-10}}
local function height(x)
  if x < points[1][1] or x > points[#points][1] then return interpolate(wing, x) end
  return interpolate(points, x)
end

-- Geographical landmarks in the painting. The active ride has the finest
-- resolution. Slow-moving peripheral scree fills the wide reverse cameras.
local registration = {{-140,0},{-95,125},{-60,240},{-32,395},{-12,525},
                      {25,780},{60,1015},{90,1300},{120,1585},{141,1745},
                      {172,1982},{220,1625},{270,1287}}
-- Wheel-touch positions picked on the upward-facing granite planes in the
-- painting. These vary independently of the silhouette formed by shrubs,
-- rear shoulders, exposed boulders and the lip of each fractured slab.
local tread = {{0,390},{52,383},{110,374},{167,371},{229,370},{303,381},
  {371,399},{438,411},{518,425},{580,436},{650,439},{716,432},{785,427},
  {850,416},{921,399},{984,383},{1055,375},{1126,362},{1190,354},
  {1265,348},{1340,350},{1412,353},{1487,358},{1552,356},{1610,353},
  {1672,340},{1730,325},{1803,306},{1855,312},{1910,339},{1982,364}}

local pc = app.pixelColor
local function rgb(r,g,b)
  return pc.rgba(math.min(255,r), math.min(255,g), math.min(255,b), 255)
end
local function smooth(t)
  t = math.max(0, math.min(1, t))
  return t * t * (3 - 2 * t)
end

-- A granite erratic has split across the first notch. The intact top and its
-- fractured front are lifted together from the original painted outcrop.
-- Picking the contour by hand leaves stone texture on both sides of the step.
local blockTop = {{1363,324},{1369,319},{1376,317},{1383,313},{1390,309},
  {1398,305},{1406,301},{1414,297},{1422,293},{1430,292},{1438,292},
  {1446,293},{1453,295},{1459,298},{1463,301},{1466,307},{1467,314},{1469,321}}
local blockFoot = {{1363,324},{1372,326},{1381,325},{1392,327},{1406,329},
  {1423,330},{1430,329},{1442,330},{1452,328},{1460,327},{1465,324},{1469,321}}

for x = 0, W - 1 do
  local wx = L + x / P
  local peak = height(wx)
  -- Follow individual wheel-sized notches at the elevation of the wheels.
  -- Both the rear lip and the sockets below belong to a broader landform.
  local underlying = 0
  for i = -6, 6 do
    underlying = underlying + height(wx + i * 2) * (7 - math.abs(i))
  end
  underlying = underlying / 49
  local massif = 0
  for i = -5, 5 do
    massif = massif + height(wx + i * 8) * (6 - math.abs(i))
  end
  massif = massif / 36
  local notch = smooth((wx - 19) / 7) * smooth((53 - wx) / 9)
  local blockX = math.floor(1363 + (wx - 23.25) * 7.65 + .5)
  local blockTopY, blockFootY
  if blockX >= 1363 and blockX <= 1469 then
    blockTopY, blockFootY = interpolate(blockTop, blockX), interpolate(blockFoot, blockX)
  end
  local sx = math.floor(interpolate(registration, wx) + .5)
  local touch = interpolate(tread, sx)
  local lowerTurn = (plate.height - touch) * .61
  local tail = plate.height - 1 - touch - lowerTurn
  for y = 0, H - 1 do
    local depth = peak - (T - y / P)
    -- A shallow bump changes the contact plane; it does not kink an entire
    -- cliff cleft twenty metres below the wheels.
    local plateDepth = depth - (peak - underlying)
    local deep = smooth((plateDepth - 2) / 18)
    local recess = peak - underlying - (massif - underlying) * deep
    local contactInfluence = math.exp(-((depth / 2.5) ^ 2))
    local offset = (depth - recess * (1 - contactInfluence * (1 - notch))
      - notch * 1.0) * 8.5
    if offset > lowerTurn then
      offset = lowerTurn + tail * (1 - math.exp(-(offset - lowerTurn) / tail))
    end
    local sy = math.floor(touch + offset + .5)
    if sy >= 0 and sy < plate.height then
      local color = plate:getPixel(sx, sy)
      if pc.rgbaA(color) >= 135 then
        -- Solid pixel edges keep the distant sky out of semi-transparent grass.
        local r, g, b = pc.rgbaR(color), pc.rgbaG(color), pc.rgbaB(color)
        bedrock:drawPixel(x, y, rgb(r, g, b))
        if depth > -1.8 and depth < 3 and r > 138 and g > 123 and b > 90
          and r >= g and r - b < 91 then
          -- Repaint the warm planes with the granite and peach highlights of
          -- the foreshortened sunset shoulders. Grass breaks up the exposure.
          local strength = 1 - math.min(1, math.abs(depth - .35) / 3)
          minerals:drawPixel(x, y, rgb(math.floor(r + strength * 5),
            math.floor(g + strength * 3), math.floor(b + strength * 5)))
        elseif depth > 2 and b >= r and b > g and g < 125 then
          -- Mineral bounce comes from the blue sky in the negative spaces
          -- between buttresses. Keep lichen, turf, and light-facing slabs warm.
          local strength = smooth((depth - 2) / 9)
          shadows:drawPixel(x, y, rgb(math.floor(r * (1 - .055 * strength)),
            math.floor(g + 2 * strength), math.floor(b + 6 * strength)))
        end
      end
    end
    if blockTopY then
      local by = math.floor(292 + (-7.3 + 2 / P - (T - y / P)) * 9.2 + .5)
      if by >= blockTopY and by <= blockFootY then
        local c = plate:getPixel(blockX, by)
        if pc.rgbaA(c) >= 145 then
          -- Opaque contact and broken vertical grain. The block is separate
          -- from the hill layer so the lip and the ravine can be adjusted.
          minerals:drawPixel(x, y, rgb(pc.rgbaR(c), pc.rgbaG(c), pc.rgbaB(c)))
          shadows:drawPixel(x, y, 0)
        end
      end
    end
  end
end
s:saveAs(root .. 'forest-mountainside.aseprite')
s:close()
