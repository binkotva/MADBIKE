-- The transparent center and the game's cutout use the same world-space outline.
local geometryFile = assert(io.open('src/scenery/redesign/forest-opening.json'))
local shape = json.decode(geometryFile:read('*a'))
geometryFile:close()
local native = 'assets-source/redesign/forest-opening.aseprite'
local sprite = Sprite(176, 144, ColorMode.RGB)
local rim = {}
for i,p in ipairs(shape.rim) do
  rim[i] = {(p[1]-shape.left)*shape.pixelsPerUnit, (shape.top-p[2])*shape.pixelsPerUnit}
end

local function layer(name)
  local l = sprite:newLayer()
  l.name = name
  return sprite:newCel(l, 1, Image(sprite.spec)).image
end
local function color(hex)
  local n=tonumber(hex,16)
  return app.pixelColor.rgba(math.floor(n/65536),math.floor(n/256)%256,n%256,255)
end
local chalk = {ink='211e23', dark='30272a', shade='443333', face='56403a',
  lip='705443', light='947458', moss='586437', leaf='819548', gold='b6bd67'}
for k,v in pairs(chalk) do chalk[k]=color(v) end
local function inside(x,y,points)
  local odd = false
  for i,b in ipairs(points) do
    local a = points[(i-2)%#points+1]
    if (a[2]>y) ~= (b[2]>y) and x < (b[1]-a[1])*(y-a[2])/(b[2]-a[2])+a[1] then
      odd = not odd
    end
  end
  return odd
end
local function polygon(im, points, color)
  local minX,minY,maxX,maxY = sprite.width,sprite.height,0,0
  for _,p in ipairs(points) do
    minX=math.min(minX,p[1]);minY=math.min(minY,p[2])
    maxX=math.max(maxX,p[1]);maxY=math.max(maxY,p[2])
  end
  for y=math.max(0,math.floor(minY)),math.min(sprite.height-1,math.ceil(maxY)) do
    for x=math.max(0,math.floor(minX)),math.min(sprite.width-1,math.ceil(maxX)) do
      if inside(x+.5,y+.5,points) then im:drawPixel(x,y,color) end
    end
  end
end

sprite.layers[1].name='Broken silhouette'
local rock=sprite.cels[1].image
-- A chipped edge bridges the smooth collision-independent window and native pixels.
for y=0,sprite.height-1 do
  for x=0,sprite.width-1 do
    local depth=100
    for i,b in ipairs(rim) do
      local a=rim[(i-2)%#rim+1]
      local dx,dy=b[1]-a[1],b[2]-a[2]
      local t=math.max(0,math.min(1,((x-a[1])*dx+(y-a[2])*dy)/(dx*dx+dy*dy)))
      depth=math.min(depth,math.sqrt((x-a[1]-t*dx)^2+(y-a[2]-t*dy)^2))
    end
    local grain=math.sin(math.floor(x/4)*1.2+math.floor(y/4)*.62)
    if depth < 1.8+grain*.9 then rock:drawPixel(x,y,chalk.ink) end
  end
end

-- Individual fractured blocks along the side faces and sill, with an asymmetrical
-- overhang and exposed strata. Local X follows the rock, local Y points into the wall.
local stone=layer('Fractured ledges')
local function face(x,y,angle,w,depth,lit)
  local a=math.rad(angle)
  local function poly(points,color)
    local out={}
    for _,p in ipairs(points) do
      out[#out+1]={x+p[1]*math.cos(a)+p[2]*math.sin(a),y+p[1]*math.sin(a)-p[2]*math.cos(a)}
    end
    polygon(stone,out,chalk[color])
  end
  poly({{0,1},{2,-2},{w*.50,-3},{w*.77,-1},{w-1,-2},{w,3},{w*.86,depth*.7},{w*.56,depth},{w*.12,depth-2}},'dark')
  poly({{1,1},{w*.14,-1},{w*.49,-2},{w*.60,0},{w*.88,-1},{w*.82,2},{w*.57,depth*.45},{w*.22,depth*.6}},lit and 'face' or 'shade')
  if lit then
    poly({{1,1},{3,-1},{w*.47,-2},{w*.42,0},{w*.18,2}},'lip')
  end
end
local strata={
  {14,119,-83,15,5,true},{17,97,-78,12,7,false},{18,86,-80,11,5,true},
  {20,72,-71,14,7,true},{23,61,-67,11,9,false},{27,50,-58,15,7,true},
  {34,39,-49,13,8,false},{44,32,-39,16,8,false},{60,21,-21,15,6,true},
  {76,15,-6,13,5,false},{88,15,3,16,7,false},{102,18,18,12,6,false},
  {122,27,28,11,7,true},{131,37,43,15,8,false},{141,49,60,14,6,true},
  {147,65,72,16,7,false},{152,87,83,11,6,false},{152,97,83,17,8,true},
  {151,118,163,13,6,false},{135,122,173,19,5,true},{109,126,178,17,6,false},
  {91,128,184,12,5,true},{65,125,186,18,6,false},{44,122,184,21,6,true},
}
for _,v in ipairs(strata) do face(table.unpack(v)) end
local life=layer('Cleft roots and moss')
local function root(points) polygon(life,points,chalk.face) end
root({{38,34},{41,32},{41,38},{38,43},{38,48},{36,51},{37,43},{39,37}})
root({{40,38},{42,38},{44,43},{47,45},{43,44}})
root({{110,17},{113,17},{114,25},{112,30},{111,35},{110,34},{111,29},{112,24}})
root({{113,23},{116,25},{117,29},{115,26},{112,25}})
for _,m in ipairs({{19,119,9},{31,120,13},{56,123,8},{113,125,12},{130,122,9},{140,120,8}}) do
  local x,y,w=table.unpack(m)
  polygon(life,{{x,y},{x+2,y-2},{x+w-1,y-1},{x+w,y+1},{x+w*.5,y+2},{x+2,y+2}},chalk.moss)
  polygon(life,{{x+1,y},{x+3,y-2},{x+w*.7,y-1},{x+w*.4,y}},chalk.leaf)
end
sprite:saveAs(native)
sprite:close()
local saved=app.open(native)
assert(#saved.layers==3)
saved:saveCopyAs('assets-source/redesign/exports/forest-opening.png')
saved:saveCopyAs('src/scenery/redesign/forest-opening.png')
saved:close()
