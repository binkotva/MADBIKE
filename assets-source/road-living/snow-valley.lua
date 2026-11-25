-- Chapter 1 uses the owner's snow-valley gameplay concept. Work at its
-- foreground pixel scale so trees, joints and snow do not dwarf the wheels.
local art = 'assets-source/road-living/'
local out = 'src/scenery/road-living/'
local pc = app.pixelColor
local floor, min, max, abs = math.floor, math.min, math.max, math.abs

local function flatten(sprite)
  local image = Image(sprite.spec)
  image:drawSprite(sprite, 1)
  return image
end

local function read(file)
  local sprite = app.open(file)
  local image = flatten(sprite)
  sprite:close()
  return image
end

local function addLayer(sprite, name, image)
  local layer = sprite:newLayer()
  layer.name = name
  sprite:newCel(layer, 1, image)
end

local function interpolate(points, x)
  for i = 2, #points do
    local a, b = points[i-1], points[i]
    if x <= b[1] then return a[2] + (b[2]-a[2])*(x-a[1])/(b[1]-a[1]) end
  end
  return points[#points][2]
end

local function mix(a,b,f)
  local function ch(get) return floor(get(a)+(get(b)-get(a))*f+.5) end
  return pc.rgba(ch(pc.rgbaR),ch(pc.rgbaG),ch(pc.rgbaB),255)
end

local function blank(w,h) return Image(w,h,ColorMode.RGB) end

local function export()
  for _, part in ipairs({'body','ledge'}) do
    local name = 'snow-valley-'..part
    local s = app.open(art..name..'.aseprite')
    local body = part=='body'
    assert(s.width==(body and 1536 or 1024) and s.height==(body and 640 or 128))
    assert(#s.frames==1 and #s.layers==(body and 5 or 2))
    local im=flatten(s)
    for x=0,s.width-1 do
      assert(pc.rgbaA(im:getPixel(x,12))==255,'wheel contact')
      if not body then assert(pc.rgbaA(im:getPixel(x,127))==0,'transparent foot') end
    end
    if body then
      for it in im:pixels() do assert(pc.rgbaA(it())==255) end
      app.command.FlattenLayers()
      app.command.ColorQuantization{ui=false,withAlpha=false,maxColors=256,algorithm='octree'}
      app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgba'}
    end
    s:saveCopyAs(out..name..'.png')
    s:close()
  end
end
if app.params.export=='yes' then export(); return end

local ref=read('assets-source/environment-2026-11-25/concepts/alpine-paintover.png')
assert(ref.width==1133 and ref.height==1388)
-- The granite painting's existing wrapped borders are preserved. Bring in
-- the concept's distinctive broad middle shelf, its sunlit buttress and the
-- small conifers growing from joints. The traced boundaries follow the rock.
local wall=app.open(art..'alpine-body.aseprite')
assert(#wall.layers==3 and wall.width==1536 and wall.height==640)
local granite=blank(wall.width,wall.height)
local restingSnow=blank(wall.width,wall.height)
local upper={{0,120},{110,113},{185,74},{257,55},{331,61},{421,43},{496,34},{572,32},{665,26},{732,25},{850,30},{949,34},{1120,37}}
local lower={{0,345},{154,349},{283,345},{409,348},{538,357},{628,352},{731,328},{864,335},{980,318},{1120,301}}
for sy=26,359 do for sx=20,1114 do
  local left=39+(359-sy)*.12
  local right=1113-(sy*.08)
  local clearance=min(sx-left,right-sx,sy-interpolate(upper,sx),interpolate(lower,sx)-sy)
  if clearance>0 then
    local x,y=sx+154,sy+116
    local c=ref:getPixel(sx,1000+sy)
    local r,g,b=pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c)
    -- All edits stay inside the existing wrapped tile. A short translucent
    -- boundary lets the reference strata meet the original painted granite.
    local a=floor(min(clearance/15,1)*255)
    local layer=(min(g,b)>157 and r>130 and abs(r-g)<65) and restingSnow or granite
    layer:drawPixel(x,y,pc.rgba(r,g,b,a))
  end
end end
addLayer(wall,'Valley buttress, talus and trees rooted in joints',granite)
addLayer(wall,'Snow lying on the stepped granite landings',restingSnow)
wall:saveAs(art..'snow-valley-body.aseprite')
wall:close()

-- Unroll two actual contact surfaces from the reference. The first sits
-- directly under the motorcycle, the second is a broad illuminated shelf
-- in the foreground. The road contour supplies their slope in the game.
local rim=blank(1024,128)
local crust=blank(1024,128)
local crown={{0,7},{58,8},{109,6},{202,8},{252,9},{289,7},{374,7},{435,9},{560,8},{618,7},{710,6},{804,8},{904,7},{968,6},{1024,7}}
local foot={{0,63},{55,88},{74,97},{124,66},{164,43},{186,41},{215,66},{260,79},{297,75},{336,51},{391,45},{430,63},{470,80},{492,94},{527,91},{590,65},{620,77},{659,93},{708,89},{768,67},{820,35},{870,45},{916,76},{941,85},{991,66},{1024,63}}
local crestA={{0,1018},{75,1021},{126,1019},{200,1018},{368,1018},{450,1016},{523,1019},{589,1017},{629,1016}}
local crestB={{194,1230},{225,1223},{265,1213},{303,1208},{331,1205},{370,1202},{401,1199},{432,1198},{476,1191},{523,1187},{550,1185},{584,1189},{627,1183},{663,1183}}
local function aSample(x,d)
  return ref:getPixel(x,min(1387,floor(interpolate(crestA,x)+d)))
end
local function bSample(x,d)
  return ref:getPixel(x,min(1387,floor(interpolate(crestB,x)+d)))
end
for x=0,1023 do
  local top=floor(interpolate(crown,x))
  local bottom=floor(interpolate(foot,x))
  for y=top,bottom do
    local d=y-top
    local c
    -- Two short joins run through the light/dark facets inside the snow lip.
    if x<25 then c=mix(bSample(629+x,d),aSample(3+x,d),x/25)
    elseif x<580 then c=aSample(x+3,d)
    elseif x<605 then c=mix(aSample(x+3,d),bSample(x-395,d),(x-580)/25)
    else c=bSample(x-395,d) end
    local r,g,b=pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c)
    local a=floor(min(1,(bottom-y)/5)*255)
    if d<20 and min(g,b)>141 and r>110 then
      crust:drawPixel(x,y,c)
    else
      rim:drawPixel(x,y,pc.rgba(r,g,b,a))
    end
  end
end
local ledge=Sprite(1024,128,ColorMode.RGB)
ledge.layers[1].name='Blue granite below the wind-cut lip'
ledge.cels[1].image=rim
addLayer(ledge,'Irregular packed snow and exposed sunlit shoulder',crust)
ledge:saveAs(art..'snow-valley-ledge.aseprite')
ledge:close()
