-- Course 14, dry-cut sandstone. The approved canyon painting supplies the
-- fracture shapes. Recut beds read horizontally and the same local colour
-- families used on the near mesas carry up into the riding surface.
local W, lip, H = 768, 96, 384
local source = app.open('assets-source/redesign/exports/terrain/canyon.png')
local reference = Image(W, lip + H, ColorMode.RGB)
reference:drawSprite(source, 1)
local sprite = Sprite(W, lip + H, ColorMode.INDEXED)
local colours = {
  -- Recesses and reflected light sampled on the lower right of the panorama.
  '000000', '2a253f', '382843', '472a42', '5a2b3a', '62353d', '753b46',
  '7a3837', '944542', '9e5c50',
  -- Hematite and ochre sampled on the near left sunlit escarpment.
  '451d1d', '5f231e', '782b1f', '7d3728', 'a04323', 'b34c29',
  'cb4f1e', 'd95f3a', 'db7029', 'e97343', 'ed872e', 'fa8e45',
  'fba22f', 'ffb757', 'ffca75', 'ffdb91',
}
local palette = Palette(#colours)
for i, hex in ipairs(colours) do
  palette:setColor(i-1, Color { r=tonumber(hex:sub(1,2),16),
    g=tonumber(hex:sub(3,4),16), b=tonumber(hex:sub(5,6),16), a=i==1 and 0 or 255 })
end
sprite:setPalette(palette)
local function sheet(name, initial)
  local layer = initial and sprite.layers[1] or sprite:newLayer()
  layer.name = name
  sprite:newCel(layer, 1, Image(sprite.spec), Point(0,0))
  return layer:cel(1).image
end

local body = sheet('01  Iron-red sediment beds', true)
local recess = sheet('02  Cool cuts under the ledges')
local light = sheet('03  Stepped sandstone crowns')
local road = sheet('04  Dust and broken shoulder')
local wear = sheet('05  Worn riding edge')

local colour = app.pixelColor
local function value(pixel)
  return .46*colour.rgbaR(pixel) + .42*colour.rgbaG(pixel) + .12*colour.rgbaB(pixel)
end
local relief = {}
for y = 0,H-1 do
  for x = 0,W-1 do
    relief[y*W+x] = value(reference:getPixel(x,y+lip))
  end
end
local function at(x,y)
  return relief[(y%H)*W+(x%W)]
end
-- A transparent frame must keep an empty margin above the high shoulder.
-- Its bottom edge uses individual chipped beds from the rock painting.
local tau = 2*math.pi
local function wave(x, period, p)
  return math.sin(x/period*tau + p)
end
local function clamp(x,a,b) return math.min(b,math.max(a,x)) end
local stone = {3,4,5,7,13,14,15,17,18,19,21,23}
local shade = {1,2,3,4,5,6,7,8,9}
local capstone = {13,14,15,17,18,19,20,21,22,23,24}
local function ink(scale, t)
  return scale[clamp(math.floor(t+.5),1,#scale)]
end
-- A slow bend, knuckles and connected vertical joints are traced from the
-- approved study. The relief reference supplies chips *within* those planes.
local beds={0,29,48,97,126,162,218,241,282,321,355,384}
local function hash(a,b,c)
  local i=(a*73+b*167+c*293)%1999
  return (i*i*83%2017)/2017
end
local function flute(x,b)
  local count=11+math.floor(hash(b,8,2)*7)
  local xx=x/W*count+hash(b,0,6)
  local k=math.floor(xx)
  local u=xx-k
  return u, k%count
end
local function bedTop(x,b)
  local function jitter(c,n)
    local p=x/W*n+hash(b%11,c,0)
    local k=math.floor(p)
    return hash(k%n,b%11,c)+(p-k)*(hash((k+1)%n,b%11,c)-hash(k%n,b%11,c))
  end
  local crest=8*wave(x,W,.6)+2*wave(x,W/3,.2)
       +14*(jitter(2,9)-.5)+5*(jitter(3,24)-.5)
  return beds[b+1]+2*math.floor(crest/2)
end
for x = 0,W-1 do
  local edges={}
  for b=0,11 do edges[b]=bedTop(x,b) end
  for y = 0,H-1 do
    local u=(x+math.floor(5*wave(y,H,1.3)))%W
    local v=(2*y)%H
    local sample=at(u,v)
    local near=(at(u-2,v)+at(u+2,v)+at(u,v-2)+at(u,v+2))/4
    local grain=clamp((.45*sample+.55*near-94)/50,-1,1)
    local yy=(y-edges[0])%H+edges[0]
    local b=0
    while b<10 and yy>=edges[b+1] do b=b+1 end
    local d=yy-edges[b]
    local h=edges[b+1]-edges[b]
    local t=d/h
    local joint,block=flute(x+math.floor(d*.19+grain*1.6),b)
    local family=hash(b,block,8)
    local chip=clamp((at(u,v)-at(u+2,v+3))/48,-1,1)
    local plane=joint<.12 and -1.0 or joint<.39 and -.38 or joint<.82 and .62 or .14
    local bounce=.36*wave(x,W,1.7)+.31*wave(y,H,2)+.29*wave(x,W/3,2)
    local bedtone=4.9+(hash(b,3,7)-.48)*1.4+bounce
    local face=bedtone+plane*.92+(family-.5)*1.1+grain*1.95+chip*.30
    body:drawPixel(x,lip+y,ink(stone,face))
    -- Long occlusion shadows sit under projecting beds. They widen under the
    -- crest and disappear around the far joint instead of outlining a stripe.
    local proj=clamp(.14+.68*wave(x,W/3,b*2.7)+.36*wave(x,W/7,b+.5),0,1)
    local belly=joint<.18 and .28 or joint<.55 and .74 or joint<.91 and .98 or .64
    local ledge=1+proj*(1.2+3.6*belly)+grain*1.5
    local overhang=proj*(1+5*belly)*(.7+hash(b,block,3)*.8)+grain*1.65
    if d>=ledge and d<ledge+overhang and proj>.21 then
      local fade=(d-ledge)/math.max(1,overhang)
      recess:drawPixel(x,lip+y,ink(shade,3.3+2.9*fade+grain*.7+bounce*.5))
    elseif joint<.036 and family>.44 and t>.07 and t<.82-grain*.11 then
      recess:drawPixel(x,lip+y,ink(shade,3.8+grain*.8+bounce*.45))
    end
    if d<ledge and proj>.18 then
      local c=1.2+3.7*proj+.8*belly+1.45*grain
      if d<1+grain*.7 and proj>.55 then c=c+1 end
      light:drawPixel(x,lip+y,ink(capstone,c))
    end
  end
  -- Keep the compact track line above the ground contact (row 26). Flakes
  -- below the riding surface are cut by the same grain as the rocky bank.
  local rim = math.floor(19+1.2*wave(x,W/6,1)+.7*wave(x,W/19,.5))
  local contact = 25 + math.floor(.9*wave(x,W/9,.1))
  local foot = math.floor(35+2.4*wave(x,W/5,0)+1.4*wave(x,W/19,1))
  for y=rim,foot+3 do
    local sample = at(x*2,80+(y-contact)*2)
    local benchSample=at(x*2,68)
    local edge=foot+clamp(math.floor((benchSample-85)/15),-3,3)
    if y<=edge then
      local d=(y-contact)/math.max(1,edge-contact)
      local t=4.5+(sample-90)/22-2.4*d
      road:drawPixel(x,y,ink(stone,t))
      if y<contact or (y==contact and sample>90) then
        local c=6.3+(sample-91)/19+.5*(contact-y)
        wear:drawPixel(x,y,ink(capstone,c))
      end
    end
  end
end
sprite:saveAs('assets-source/redesign/shelves/canyon-14-pixel.aseprite')
