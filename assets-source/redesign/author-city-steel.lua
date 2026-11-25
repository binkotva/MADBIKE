-- Modular elevated railway. All three parts share the ironwork of the same bridge.
-- Left: two bearing heads and a repeating lattice column. Right: plate girder fascia.
local root = 'assets-source/redesign/'
local sprite = Sprite(144, 96, ColorMode.RGB)
local rgba = app.pixelColor.rgba
local ink = rgba(15, 22, 38, 255)
local web = rgba(39, 47, 64, 255)
local steel = rgba(58, 68, 82, 255)
local cool = rgba(87, 102, 113, 255)
local gold = rgba(143, 111, 86, 255)
local glint = rgba(195, 151, 99, 255)
local rust = rgba(94, 75, 70, 255)
local bolt = rgba(123, 132, 135, 255)
local plate = sprite.layers[1]
plate.name = 'Cast bearings and paired chords'
local details = sprite:newLayer()
details.name = 'Lacing, plates and rivet heads'
local base, face = Image(sprite.spec), Image(sprite.spec)
local function rect(img, x, y, w, h, paint)
  for py=y,y+h-1 do for px=x,x+w-1 do img:drawPixel(px,py,paint) end end
end
local function rivet(x, y, color)
  rect(face,x,y,2,2,ink)
  face:drawPixel(x,y,color)
end

-- A broad cast saddle tapers into the two uprights. Open triangular pockets
-- are real alpha so windows and the far-side ironwork remain visible.
for variant=0,1 do
  local top=variant*24
  for y=0,23 do
    local cut=math.max(0,math.floor((y-4)*.72))
    for x=cut,47-cut do
      local pocket=(x>7+y*.36 and x<17 and y>6 and y<19) or
                   (47-x>7+y*.36 and 47-x<17 and y>6 and y<19)
      if not pocket then
        local c=(y<2 or x==cut or x==47-cut or y==23) and ink or
          ((y==3 or x==cut+1) and gold or (x<24 and steel or web))
        base:drawPixel(x,top+y,c)
      end
    end
  end
  rect(face,4,top+5,40,1,cool)
  rect(face,17,top+10,14,7,ink)
  rect(face,18,top+11,12,4,variant==0 and rust or steel)
  for _,x in ipairs({6,15,32,40}) do rivet(x,top+3,bolt) end
  rivet(20,top+12,gold)
  rivet(27,top+12,cool)
end

-- The shaft is an open built-up column; the two continuous flanges have
-- different lighting. Each 48-pixel course is aligned at the bottom splice.
for y=0,47 do
  local yy=48+y
  for _,left in ipairs({13,29}) do
    rect(base,left,yy,6,1,ink)
    rect(base,left+1,yy,3,1,left==13 and steel or web)
    if y%16<12 then base:drawPixel(left+1,yy,left==13 and cool or steel) end
  end
  local step = y%24
  local x=18+math.floor(step*11/23)
  local other=47-x
  rect(base,other-1,yy,3,1,ink)
  base:drawPixel(other,yy,web)
  rect(base,x-1,yy,3,1,ink)
  base:drawPixel(x,yy,y<24 and rust or steel)
end
for _,y in ipairs({51,75}) do
  rect(face,12,y,24,6,ink)
  rect(face,13,y+1,22,3,steel)
  rect(face,14,y+1,9,1,cool)
  for _,x in ipairs({15,29}) do rivet(x,y+2,bolt) end
end

-- Rolled plate girder web (96 x 16, loops in X). Its downstage flange is
-- darker than the driveable cap and reads as a single load-bearing section.
rect(base,48,0,96,16,ink)
rect(base,48,1,96,12,web)
rect(base,48,2,96,2,steel)
rect(base,48,10,96,1,steel)
rect(base,48,13,96,1,steel)
rect(face,48,14,96,1,web)
for _,x in ipairs({50,80,112,142}) do
  rect(face,x-2,2,4,11,ink)
  rect(face,x-1,3,2,9,steel)
  rivet(x-1,4,cool)
  rivet(x-1,10,rust)
end
for _,x in ipairs({59,72,91,104,123,136}) do
  face:drawPixel(x,3,cool)
  face:drawPixel(x,10,rust)
end
sprite:newCel(plate,1,base,Point(0,0))
sprite:newCel(details,1,face,Point(0,0))
sprite:saveAs(root..'city-steel.aseprite')
sprite:close()
local master=app.open(root..'city-steel.aseprite')
assert(#master.layers==2 and master.width==144 and master.height==96)
app.command.ColorQuantization{ui=false,withAlpha=true,maxColors=16,algorithm='octree'}
app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgb'}
master:saveCopyAs('src/scenery/redesign/city-steel.png')
master:close()
