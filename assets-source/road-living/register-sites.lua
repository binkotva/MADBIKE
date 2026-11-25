-- Register an individual ImageGen paintover (image 1 = the actual gameplay
-- frame) to the exact profile from project-road.mjs. The panorama, rider and
-- tires come from their original pixels. The alpha field limits each insert
-- to its world site rather than fixing it to the screen or whole course.
local root='assets-source/road-living/'
local runtime='src/scenery/road-living/'
local temp=app.params.input
local profiles=dofile(root..'registration/projections.lua')
local pc=app.pixelColor
local floor,min,max=math.floor,math.min,math.max
local function read(path)
  local s=app.open(path)
  local im=Image(s.width,s.height,ColorMode.RGB)
  im:drawSprite(s,1);s:close();return im
end
local function feather(t)
  t=max(0,min(t,1))
  return t*t*(3-2*t)
end
local function export(im,path)
  local s=Sprite(im.width,im.height,ColorMode.RGB)
  s.cels[1].image=im;s:saveCopyAs(path);s:close()
end
local function rgb(c,a)
  return pc.rgba(pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c),a)
end
local function mix(a,b,t)
  if t<=0 then return a elseif t>=1 then return b end
  return pc.rgba(floor(pc.rgbaR(a)*(1-t)+pc.rgbaR(b)*t),floor(pc.rgbaG(a)*(1-t)+pc.rgbaG(b)*t),floor(pc.rgbaB(a)*(1-t)+pc.rgbaB(b)*t),255)
end
for _,p in ipairs(profiles) do if p.name==app.params.theme or not app.params.theme then
  local original,paint
  if temp then
    original=read(p.path);paint=read(temp..'/'..p.name..'.png')
  else
    local master=app.open(root..p.name..'-site.aseprite')
    original=Image(master.layers[1]:cel(1).image)
    paint=Image(master.layers[2]:cel(1).image)
    master:close()
  end
  local body=read(runtime..p.name..'-body.png')
  local ledge=read(runtime..p.name..'-ledge.png')
  local w,h=original.width,original.height
  local top=h
  for _,v in ipairs(p.road) do top=min(top,max(0,v)) end
  local patch=Image(w,h-top,ColorMode.RGB)
  local composition=Image(w,h-top,ColorMode.RGB)
  local concept=Image(original)
  local leftWheel=min(p.tires[1][1],p.tires[2][1])
  local rightWheel=max(p.tires[1][1],p.tires[2][1])
  local axleY=(p.tires[1][2]+p.tires[2][2])/2
  local texel=p.scale*.062
  for x=0,w-1 do
    local road=p.road[x+1]
    local grade=math.abs((p.road[min(w,x+2)]-p.road[max(1,x)])/2)
    local edge=max(4,p.scale*(.6+min(1,grade))*.8)
    local side=feather(min(x,w-1-x)/min(92,w*.12))
    local lx=floor((x-p.ox)/texel+p.id*179)%ledge.width
    for y=max(0,road),h-1 do
      local d=y-road
      local city=p.name=='city'
      local depth=city and 19*.145*p.scale or (h-road)
      local a=side*feather(d/2)*feather((h-1-y)/min(64,h*.075))
      -- Archived portrait captures include the original touch controls. Keep
      -- the entire handset control band out of the scenery texture.
      if w<500 then a=a*feather((h-118-y)/46)
      else
        local toControl=max(min(x,w-1-x)-218,h-y-119)
        a=a*feather(toControl/22)
      end
      if city then a=a*feather((depth-d)/5) end
      local preserve=false
      for _,wh in ipairs(p.tires) do
        local rr=p.scale*2.08
        if (x-wh[1])^2+(y-wh[2])^2<rr^2 then preserve=true end
      end
      if a>0 then
        local sx=min(paint.width-1,floor(x*paint.width/w))
        -- A few screen pixels of headroom protect the painting from
        -- including any inaccurate generated projection above the true road.
        local sy=min(paint.height-1,floor((y+max(0,8-d*.12))*paint.height/h))
        local c=paint:getPixel(sx,sy)
        local ly=min(ledge.height-1,floor(d/texel+12))
        local l=ledge:getPixel(lx,ly)
        local cover=(1-feather((d-edge)/(edge*1.5)))*pc.rgbaA(l)/255
        c=mix(c,l,cover)
        -- The runtime patch has continuous alpha beneath the entire vehicle.
        -- Reconstruct its former footprint from the same world-pinned body
        -- and shelf that the renderer would draw after the bike moves away.
        local vehicleDistance=max(leftWheel-x,x-rightWheel,y-axleY,axleY-y-6*p.scale)
        local reconstruct=1-feather((vehicleDistance-3.6*p.scale)/(2.5*p.scale))
        if p.name=='volcanic' then
          -- Two manually selected basalt faces sit well below the archived
          -- silhouette, beyond the vehicle and above any control overlay.
          -- The rest of this site comes from clean native strata.
          local left=feather(min(x-44,207-x,y-460,651-y)/26)
          local right=feather(min(x-856,1157-x,y-539,653-y)/28)
          reconstruct=max(reconstruct,1-max(left,right))
        end
        if reconstruct>0 then
          local by=floor((y-p.oy)/texel)%body.height
          local bx=floor((x-p.ox)/texel+((p.id*179)%ledge.width))%body.width
          local stone=body:getPixel(bx,by)
          local exposure=max(0,min(1,(1.6-grade)/.95))
          c=mix(c,mix(stone,l,pc.rgbaA(l)/255*exposure),reconstruct)
        end
        local site=rgb(c,floor(255*a+.5))
        patch:drawPixel(x,y-top,site)
        if not preserve then composition:drawPixel(x,y-top,site) end
      end
    end
  end
  concept:drawImage(composition,Point(0,top))
  export(patch,runtime..p.name..'-site.png')
  export(concept,root..'concepts/'..p.name..'.png')
  -- Persist genuine independent art and the protected underlying game frame
  -- in one editable Aseprite file for future adjustment of the mask.
  local s=Sprite(w,h,ColorMode.RGB)
  s.layers[1].name='Original game capture, protected'
  s.cels[1].image=original
  local raw=Image(w,h,ColorMode.RGB)
  for it in raw:pixels() do
    it(paint:getPixel(floor(it.x*paint.width/w),floor(it.y*paint.height/h)))
  end
  local study=s:newLayer();study.name='Generator study, original framing'
  s:newCel(study,1,raw);study.isVisible=false
  local terrain=s:newLayer();terrain.name='Gameplay terrain, reconstructed beneath the rider'
  s:newCel(terrain,1,patch,Point(0,top));terrain.isVisible=false
  local l=s:newLayer();l.name='Registered composition with original tires'
  s:newCel(l,1,composition,Point(0,top))
  s:saveAs(root..p.name..'-site.aseprite');s:close()
  print(p.name,'world',-p.ox/p.scale,(p.oy-top)/p.scale,w/p.scale,(h-top)/p.scale)
end end
