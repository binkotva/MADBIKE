-- Carry a fragment of the actual registered foreground into the continuous
-- material. Each crop is inside the real terrain and excludes the rider, HUD
-- and touch controls. The urban road only receives a shallow steel insert.
local root='assets-source/road-living/'
local profiles=dofile(root..'registration/projections.lua')
local pc=app.pixelColor
local floor,min,max=math.floor,math.min,math.max
-- Source crop in the game capture, corresponding deck strip, destination x/y.
local crops={
  forest={672,549,178,95,925,75,110},
  canyon={704,517,178,95,1055,464,68},
  coast={490,574,110,58,472,377,101},
  quarry={66,655,70,47,250,94,133},
  volcanic={880,553,178,88,65,394,96},
  autumn={448,497,178,95,525,100,55},
  city={0,0,0,0,730,0,0},
  dawn={199,631,95,52,186,342,112}
}
local function opacity(t)
  t=max(0,min(t,1))
  return t*t*(3-2*t)
end
local function color(c,alpha)
  return pc.rgba(pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c),floor(alpha*255+.5))
end
local function saveLayer(s,name,img,pos)
  for _,existing in ipairs(s.layers) do
    if existing.name==name then s:deleteLayer(existing);break end
  end
  local layer=s:newLayer()
  layer.name=name
  s:newCel(layer,1,img,pos)
  s:saveAs(s.filename)
  s:close()
end
for index,p in ipairs(profiles) do if not app.params.theme or app.params.theme==p.name then
  local c=crops[p.name]
  local study=app.open(root..p.name..'-site.aseprite')
  local frame=Image(study.spec)
  frame:drawSprite(study,1)
  local raw=Image(study.layers[2]:cel(1).image)
  study:close()
  local ratio=p.scale*.062
  if p.name~='city' then
    local body=app.open(root..p.name..'-body.aseprite')
    local w,h=floor(c[3]/ratio),floor(c[4]/ratio)
    local patch=Image(w,h,ColorMode.RGB)
    for it in patch:pixels() do
      local x,y=it.x,it.y
      local u,v=x/w,y/h
      -- Slanted borders end inside the geological face and blend before the
      -- repeat boundaries. The selected crop retains its original pixel scale.
      local left=.14+.09*math.sin(v*6.3+index)
      local right=.88-.10*v+.035*math.sin(8*v)
      local top=.075+.105*math.abs(math.sin(u*4.2+index))
      local bottom=.91-.16*u+.045*math.sin(5*u)
      local a=opacity(min((u-left)*8,(right-u)*8,(v-top)*6,(bottom-v)*7))*.90
      local source=frame:getPixel(c[1]+floor(x*ratio),c[2]+floor(y*ratio))
      if a>0 then it(color(source,a)) end
    end
    saveLayer(body,'Outcrop from the registered course study',patch,Point(c[6],c[7]))
  end
  local ledge=app.open(root..p.name..'-ledge.aseprite')
  -- Only the existing stone or steel silhouette is eligible. The wheel
  -- contact, the opaque deck and all irregular transparent edges stay intact.
  local flat=Image(ledge.spec)
  flat:drawSprite(ledge,1)
  local sw=frame.width<500 and 85 or 130
  local width=floor(sw/ratio)
  local urban=p.name=='city'
  local height=urban and 17 or 36
  local px=65+(index*53)%380
  local py=urban and 19 or 27
  local strip=Image(width,height,ColorMode.RGB)
  for it in strip:pixels() do
    local x,y=it.x,it.y
    local sx=c[5]+floor(x*ratio)
    local sy=p.road[sx+1]+(urban and 9 or 15)+floor(y*ratio)
    if p.name=='volcanic' then sx=880+floor(x*ratio);sy=553+floor(y*ratio) end
    local inside=pc.rgbaA(flat:getPixel(px+x,py+y))/255
    local a=inside*opacity(min(x/18,(width-1-x)/26,y/5,(height-1-y)/7))*(urban and .88 or .76)
    if a>0 then it(color(raw:getPixel(sx,sy),a)) end
  end
  saveLayer(ledge,urban and 'Bridge fascia from the original course study' or 'Shelf detail from the original course study',strip,Point(px,py))
end end
