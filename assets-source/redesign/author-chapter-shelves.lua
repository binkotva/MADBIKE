-- The shelf and the deeper stratum have different orientations in world space.
-- Rows 0..95 are registered to the contact plane. Rows 96..479 are a
-- seamless two-axis section through the original geological master.
local root = 'assets-source/redesign/'
local knots = dofile(root .. 'granite-touchline.lua')
local worn = dofile(root .. 'granite-tread.lua')
local pc = app.pixelColor
local W,cap,wall = 768,96,384
local function flatten(path)
  local sprite = app.open(path)
  local image = Image(sprite.width, sprite.height, ColorMode.RGB)
  image:drawSprite(sprite, 1)
  sprite:close()
  return image
end
local plate = flatten(root .. 'terrain-sources/opening-granite-spur.png')
local function touch(x)
  for i=2,#knots do
    local a,b = knots[i-1],knots[i]
    if x <= b[1] then return a[2]+(b[2]-a[2])*(x-a[1])/(b[1]-a[1]) end
  end
  return knots[#knots][2]
end
local study = Image(W+112,cap,ColorMode.RGB)
for x=0,study.width-1 do
  local sx = 116 + 2*x
  for y=0,cap-1 do
    local depth = 2*y-4
    local c = plate:getPixel(sx, math.floor(touch(sx)+depth+.5))
    study:drawPixel(x,y,worn(c, depth/8.5))
  end
end
-- Find a wandering concealed join through compatible cracks in the upper
-- shelf, keeping the light direction unmirrored as the terrain cycles.
local previous,parents = {},{}
for y=0,cap-1 do
  local row={}; parents[y]={}
  for x=0,111 do
    local p,q = study:getPixel(x,y),study:getPixel(W+x,y)
    local dr,dg,db=pc.rgbaR(p)-pc.rgbaR(q),pc.rgbaG(p)-pc.rgbaG(q),pc.rgbaB(p)-pc.rgbaB(q)
    local best=x
    if y>0 then
      for k=math.max(0,x-1),math.min(111,x+1) do
        if previous[k]<previous[best] then best=k end
      end
    end
    row[x]=dr*dr+dg*dg+db*db+(previous[best] or 0);parents[y][x]=best
  end
  previous=row
end
local best=0
for x=1,111 do if previous[x]<previous[best] then best=x end end
local seam={}
for y=cap-1,0,-1 do seam[y]=best;best=parents[y][best] end
-- Chapter-specific bounce light comes from the existing rock studies.
-- Shadows, warm faces and sunlit tread have distinct pigments.
local colors={
 forest={{36,43,58},{128,116,106},{231,207,161},.45},
 canyon={{72,40,47},{160,89,58},{243,185,115},.18},
 alpine={{41,55,77},{123,141,151},{230,235,221},.30},
 coast={{49,64,72},{137,129,100},{236,219,159},.28},
 quarry={{44,52,59},{131,128,116},{211,206,179},.18},
 volcanic={{45,39,51},{104,81,78},{179,134,107},.22},
 autumn={{50,43,49},{145,109,76},{233,199,128},.30},
 glacier={{42,67,91},{128,165,182},{233,246,244},.15},
 dawn={{53,49,70},{145,124,131},{245,209,165},.30},
}
local function clamp(n) return math.max(0,math.min(255,math.floor(n+.5))) end
local function pigment(c,palette)
  local r,g,b=pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c)
  local value=(r*.30+g*.52+b*.18)/255
  local a,bound=1,2
  local k=value/.51
  if value>.51 then a,bound,k=2,3,(value-.51)/.49 end
  local function channel(n,source)
    local pigment=palette[a][n]+(palette[bound][n]-palette[a][n])*k
    return clamp(pigment + (source - value*255)*palette[4])
  end
  return pc.rgba(channel(1,r),channel(2,g),channel(3,b),255)
end
for name,palette in pairs(colors) do
  local mass=flatten(root .. 'terrain/' .. name .. '.aseprite')
  local sprite=Sprite(W,cap+wall,ColorMode.RGB)
  sprite.layers[1].name='World-registered mineral beds'
  local base=sprite.cels[1].image
  for y=0,wall-1 do for x=0,W-1 do
    local original=mass:getPixel(x*2,y*2)
    local grade=pigment(original,palette)
    local function blend(channel)
      return clamp(channel(original)*.65+channel(grade)*.35)
    end
    base:drawPixel(x,cap+y,pc.rgba(blend(pc.rgbaR),blend(pc.rgbaG),blend(pc.rgbaB),255))
  end end
  local layer=sprite:newLayer()
  layer.name='Registered worn tread and exposed shoulder'
  local shelf=sprite:newCel(layer,1,Image(sprite.spec)).image
  for y=0,15 do for x=0,W-1 do
    local c=study:getPixel(x<=seam[y] and x+W or x,y)
    local graded=pigment(c,palette)
    -- Only the few texels worn by wheels follow the incline. The rest of
    -- the rock keeps its natural orientation, even below a steep turn.
    local level=(pc.rgbaR(c)+pc.rgbaG(c)+pc.rgbaB(c))/765
    local coverage=math.max(0,math.min(1,(8+6*(level-.5)-y)/7))
    if coverage>0 then
      shelf:drawPixel(x,y,pc.rgba(pc.rgbaR(graded),pc.rgbaG(graded),pc.rgbaB(graded),clamp(coverage*255)))
    end
  end end
  sprite:saveAs(root .. 'shelves/'..name..'.aseprite')
  sprite:close()
end
