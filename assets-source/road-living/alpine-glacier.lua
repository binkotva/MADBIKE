-- Mad Bike. Run in Aseprite from the project directory.
-- The alpine paintover and the owner's clipboard reference have identical RGB pixels.
local ref = app.open('assets-source/environment-2026-11-25/concepts/alpine-paintover.png')
assert(ref.width == 1133 and ref.height == 1388)
local source = Image(ref.spec)
source:drawSprite(ref, 1)
ref:close()
local p = app.pixelColor
local floor, abs, min, max = math.floor, math.abs, math.min, math.max
local width = 768
local function pick(x, y)
  return source:getPixel(floor(x), floor(y))
end
local function rgb(r, g, b)
  return p.rgba(min(255,max(0,floor(r))), min(255,max(0,floor(g))), min(255,max(0,floor(b))), 255)
end
local function colourDistance(a, b)
  return abs(p.rgbaR(a)-p.rgbaR(b))+abs(p.rgbaG(a)-p.rgbaG(b))+abs(p.rgbaB(a)-p.rgbaB(b))
end
-- Select a continuous cut through matching colours inside the overlapped stone.
-- Neither side is mirrored: the direction of sunlight survives the join.
local function cut(length, overlap, price, fixedEnd)
  local previous, parents = {}, {}
  for i = 1, overlap do previous[i] = fixedEnd and i~=fixedEnd and math.huge or 0 end
  for row = 0, length-1 do
    local nextRow, steps = {}, {}
    for i = 1, overlap do
      local from = i
      if i > 1 and previous[i-1] < previous[from] then from = i-1 end
      if i < overlap and previous[i+1] < previous[from] then from = i+1 end
      nextRow[i] = previous[from] + price(row, i) + 40 / min(i,overlap+1-i)
      steps[i] = from
    end
    previous, parents[row] = nextRow, steps
  end
  local pos = 1
  for i = 2, overlap do if previous[i] < previous[pos] then pos = i end end
  if fixedEnd then pos=fixedEnd end
  local edge = {}
  for row = length-1, 0, -1 do edge[row], pos = pos, parents[row][pos] end
  return edge
end
local function wrap(patch, height, excessY, targetWidth)
  local width=targetWidth or patch.width-76
  local overlap = patch.width-width
  local horizontalCut = cut(patch.height, overlap-2, function(y,x)
    return colourDistance(patch:getPixel(x,y),patch:getPixel(x+width,y))
  end)
  local horizontal = Image(width,patch.height,ColorMode.RGB)
  for y = 0,patch.height-1 do for x = 0,width-1 do
    horizontal:drawPixel(x,y,patch:getPixel(x < horizontalCut[y] and x+width or x,y))
  end end
  if excessY == 0 then return horizontal end
  local function rowMismatch(x,y)
    return colourDistance(horizontal:getPixel(x,y),horizontal:getPixel(x,y+height))
  end
  local freeCut = cut(width,excessY-2,rowMismatch)
  -- A painted shelf crossing the side of the canvas has to resume at the
  -- same height on its other side, including inside the overlap.
  local verticalCut = cut(width,excessY-2,rowMismatch,freeCut[0])
  local result = Image(width,height,ColorMode.RGB)
  for y=0,height-1 do for x=0,width-1 do
    result:drawPixel(x,y,horizontal:getPixel(x,y < verticalCut[x] and y+height or y))
  end end
  return result
end
local function registerBodyEdges(im)
  -- A single shared sample on each border keeps the same rock/snow colour
  -- when viewed at fractional pixel scale. Taper into the nearby brushwork.
  for _,axis in ipairs({'x','y'}) do
    local span=axis=='x' and im.width or im.height
    local cross=axis=='x' and im.height or im.width
    for depth,weight in ipairs({.5,.18,.05}) do
      local low,high=depth-1,span-depth
      for i=0,cross-1 do
        local ax,ay,bx,by=i,low,i,high
        if axis=='x' then ax,ay,bx,by=low,i,high,i end
        local a,b=im:getPixel(ax,ay),im:getPixel(bx,by)
        local function mix(c,d)
          return rgb(p.rgbaR(c)*(1-weight)+p.rgbaR(d)*weight+.5,
                     p.rgbaG(c)*(1-weight)+p.rgbaG(d)*weight+.5,
                     p.rgbaB(c)*(1-weight)+p.rgbaB(d)*weight+.5)
        end
        im:drawPixel(ax,ay,mix(a,b))
        im:drawPixel(bx,by,mix(b,a))
      end
    end
  end
end
local function profile(points,x)
  for i=2,#points do
    local a,b=points[i-1],points[i]
    if x<=b[1] then return floor(a[2]+(b[2]-a[2])*(x-a[1])/(b[1]-a[1])) end
  end
  return points[#points][2]
end
-- Slightly broken, nearly level upper crust; deep angular fingers beneath the cap.
local alpineTop = {{0,8},{32,8},{52,6},{68,9},{114,8},{145,10},{176,9},{210,7},{236,10},{289,10},{319,8},{358,9},{384,11},{444,8},{497,10},{559,6},{583,9},{617,9},{650,8},{683,10},{705,8},{744,10},{768,8}}
local glacierTop = {{0,9},{37,8},{74,10},{119,6},{181,8},{234,10},{270,7},{306,9},{344,9},{380,6},{428,7},{475,10},{529,7},{583,10},{615,6},{671,9},{734,8},{768,9}}
local alpineFoot = {{0,68},{22,78},{29,78},{36,67},{83,54},{89,40},{134,37},{153,63},{172,68},{196,91},{211,88},{220,72},{273,48},{301,50},{307,34},{331,39},{354,69},{390,78},{408,101},{443,84},{465,54},{493,42},{524,39},{543,63},{573,66},{590,97},{627,115},{644,108},{650,94},{678,81},{701,51},{723,51},{739,71},{768,68}}
local glacierFoot = {{0,72},{36,64},{47,43},{68,41},{98,68},{111,94},{132,99},{169,71},{191,70},{219,109},{249,118},{270,98},{286,58},{330,45},{357,54},{379,82},{399,87},{413,67},{447,42},{471,49},{491,81},{520,100},{552,93},{573,61},{599,58},{617,76},{640,87},{661,78},{684,47},{714,40},{738,65},{768,72}}
local function newLayer(sprite,name,im)
  local l=sprite:newLayer()
  l.name=name
  sprite:newCel(l,1,im)
end
local concept = app.open('assets-source/road-living/glacier-concept.png')
assert(concept.width == 1672 and concept.height == 941)
local iceSource = Image(concept.spec)
iceSource:drawSprite(concept,1)
concept:close()
local function makeBody(name)
  local plate=app.open('assets-source/road-living/'..name..'-wall-painting.png')
  assert(plate.width==1942 and plate.height==809)
  local original=Image(plate.spec)
  original:drawSprite(plate,1)
  plate:close()
  local patch=Image(1748,734,ColorMode.RGB)
  for y=0,patch.height-1 do for x=0,patch.width-1 do
    local sx,sy=floor(x*original.width/patch.width),floor(y*original.height/patch.height)
    local c=original:getPixel(sx,sy)
    if name=='alpine' and sx>=1355 and sx<=1547 and sy>=210 and sy<=305 then
      local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
      if b<g*1.12 and b<149 and r<225 then
        -- Clear the painted bush from this shelf; it gets a single smaller
        -- specimen from the accepted in-game paintover on its own native layer.
        c=original:getPixel(1334+(sx-1355)%22,264+(sy-210)%13)
      end
    end
    patch:drawPixel(x,y,c)
  end end
  return wrap(patch,640,94,1536)
end
local function saveBody(name,isIce)
  local surface=makeBody(name)
  registerBodyEdges(surface)
  local w,h=surface.width,surface.height
  local rock=Image(surface)
  local snow=Image(w,h,ColorMode.RGB)
  for y=0,h-1 do for x=0,w-1 do
    local c=surface:getPixel(x,y)
    local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
    if r>147 and g>171 and b>179 and r<b+12 then
      snow:drawPixel(x,y,c)
      rock:drawPixel(x,y,rgb(r*.55,g*.56,b*.61))
    end
  end end
  local s=Sprite(w,h,ColorMode.RGB)
  s.layers[1].name=isIce and 'Glacial ice, blue planes and moraine' or 'Fractured rock and talus'
  s.cels[1].image=rock
  newLayer(s,'Snow resting on horizontal ledges',snow)
  if isIce then
    local ice=Image(w,h,ColorMode.RGB)
    for y=0,h-1 do for x=0,w-1 do
      local c=rock:getPixel(x,y)
      local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
      if b-r>57 and g-r>23 and r<143 then
        ice:drawPixel(x,y,c)
        rock:drawPixel(x,y,rgb(r*.83+g*.17,g*.73+b*.27,b*.84))
      end
    end end
    s.cels[1].image=rock
    newLayer(s,'Transmitted light inside exposed ice',ice)
  else
    local plant=Image(w,h,ColorMode.RGB)
    for j=0,40 do for i=0,67 do
      local c=pick(982+i,1066+j)
      local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
      if r<199 and g<157 and b<99 and g>b*1.30 and r>g*.9 then
        plant:drawPixel(1266+i,214+j,c)
      end
    end end
    newLayer(s,'Single dwarf shrub from the alpine master',plant)
  end
  s:saveAs('assets-source/road-living/'..name..'-body.aseprite')
  s:close()
end
local function saveLedge(name,isIce)
  local top=isIce and glacierTop or alpineTop
  local foot=isIce and glacierFoot or alpineFoot
  local patch=Image(844,128,ColorMode.RGB)
  -- Trace the snow-covered wheel-bearing face through the valley in the stage-82 concept.
  local lip={{610,751},{635,751},{653,754},{684,756},{696,760},{712,772},{736,794},
    {763,812},{790,811},{817,805},{840,798},{863,792},{881,785},{898,792},
    {923,799},{952,811},{979,818},{1000,826},{1026,835},{1051,840},{1073,831},
    {1101,820},{1126,808},{1150,794},{1170,780}}
  for y=0,127 do for x=0,843 do
    -- The lower boundary of the wheels on the reference is at 1015.
    -- Sample within the shelf, preserving its real snow-to-cliff transition.
    if isIce then
      local sx=floor(610+x*.64)
      local sy=min(940,profile(lip,sx)+4+floor(y*.74))
      patch:drawPixel(x,y,iceSource:getPixel(sx,sy))
    else
      patch:drawPixel(x,y,pick(5+x*.73,1017+y*.85))
    end
  end end
  local tiled=wrap(patch,128,0)
  local rim,trail=Image(width,128,ColorMode.RGB),Image(width,128,ColorMode.RGB)
  local ice=Image(width,128,ColorMode.RGB)
  for x=0,width-1 do
    local crown,base=profile(top,x),profile(foot,x)
    for y=crown,base do
      local iy=y-crown
      local c=tiled:getPixel(x,iy)
      local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
      local tangent=min(1,(base-y)/4)
      local alpha=floor(255*tangent)
      rim:drawPixel(x,y,p.rgba(r,g,b,alpha))
      if iy<14 and b>r-8 and g>140 then
        trail:drawPixel(x,y,c)
        rim:drawPixel(x,y,rgb(r*.72,g*.76,b*.81))
      end
      if isIce and iy>=14 and r+45<b and g>r+22 then
        ice:drawPixel(x,y,p.rgba(r,g,b,alpha))
        rim:drawPixel(x,y,p.rgba(floor(r*.78),floor(g*.75),floor(b*.83),alpha))
      end
    end
  end
  local s=Sprite(width,128,ColorMode.RGB)
  s.layers[1].name='Broken cliff below the contact'
  s.cels[1].image=rim
  newLayer(s,'Packed snow under the wheels',trail)
  if isIce then newLayer(s,'Split ice beneath the snow cornice',ice) end
  s:saveAs('assets-source/road-living/'..name..'-ledge.aseprite')
  s:close()
end
for _,name in ipairs({'alpine','glacier'}) do
  if not app.params.chapter or app.params.chapter==name then
    saveBody(name,name=='glacier')
    if app.params.part~='body' then saveLedge(name,name=='glacier') end
  end
end
