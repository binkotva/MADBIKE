-- Extend the registered course paintings across ordinary routes. Rebuild in
-- Aseprite with --script-param theme=canyon (or coast, quarry, autumn).
-- A second run with --script-param export=yes reopens and validates the masters.
local root='assets-source/road-living/'
local runtime='src/scenery/road-living/'
local pc=app.pixelColor
local floor,min,max,abs=math.floor,math.min,math.max,math.abs
local profiles=dofile(root..'registration/projections.lua')
local themes={
  canyon={
    strata='Iron-red sandstone benches and darker bedding planes',
    tread='Sand settling onto the sheltered sandstone lip',
    body={{220,1030,408,698,59,52},{555,1192,388,688,732,457},{78,519,414,678,-120,766}},
    edge={{122,206,24},{352,503,186},{562,674,453},{822,939,718},{1040,1196,994},{133,200,1353}}},
  coast={
    strata='Sea-cut slate terraces, salt ledges and grasses rooted in fissures',
    tread='Exposed coastal slate and pale salt crust',
    body={{67,562,427,682,22,-44},{251,792,423,709,757,217},{67,489,435,680,46,506},{417,785,439,700,918,721}},
    edge={{89,170,28},{276,355,202},{482,569,396},{711,772,588},{297,353,814},{493,565,1016},{92,168,1240}}},
  quarry={
    strata='Worked granite benches, upright cuts and fracture beds',
    tread='Pale broken stone on the worked ledges',
    body={{21,217,405,712,115,43},{128,377,426,724,773,231},{29,210,480,720,1184,628},{44,235,446,721,318,668}},
    edge={{32,65,30},{85,161,156},{179,214,406},{237,334,558},{38,67,844},{186,214,1024},{90,157,1195}}},
  autumn={
    strata='Slanted schist benches and leaf-filled pockets',
    tread='Leaves and exposed sunlit stone on the outer shelf',
    body={{320,864,335,687,-31,-58},{867,1189,363,686,851,267},{265,909,349,693,167,528},{873,1177,366,675,1182,745}},
    edge={{529,648,25},{475,584,258},{958,1031,483},{1197,1261,674},{548,646,900},{969,1032,1126},{458,553,1308}}}
}
local function feather(v)
  v=max(0,min(1,v))
  return v*v*(3-2*v)
end
local function alpha(c,k)
  return pc.rgba(pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c),min(255,floor(pc.rgbaA(c)*k+.5)))
end
local function rgba(w,h) return Image(w,h,ColorMode.RGB) end
local function add(s,name,im,first)
  local l=first and s.layers[1] or s:newLayer()
  l.name=name
  if first then s.cels[1].image=im else s:newCel(l,1,im) end
end
local function flatten(s)
  local im=rgba(s.width,s.height);im:drawSprite(s,1);return im
end
local function getProfile(name)
  for _,p in ipairs(profiles) do if p.name==name then return p end end
end
local function baseMaster(name,part,width,layerCount)
  local original=app.open(root..name..'-'..part..'.aseprite')
  local h=original.height
  local s=Sprite(width,h,ColorMode.RGB)
  -- Keep every original drawing layer editable. A fresh execution starts
  -- from those original layers, so the additions are never applied twice.
  for i=1,layerCount do
    local l=original.layers[i];local cel=l:cel(1)
    local im=rgba(width,h)
    for x=0,width-1,original.width do
      im:drawImage(cel.image,Point(cel.position.x+x,cel.position.y))
    end
    add(s,l.name,im,i==1)
  end
  original:close()
  return s
end
local function export(name)
  for _,part in ipairs({'body','ledge'}) do
    local key=name..'-'..part
    local s=app.open(root..key..'.aseprite')
    local body=part=='body'
    assert(s.width==1536 and s.height==(body and 960 or 128))
    assert(#s.layers==(body and 4 or 5) and #s.frames==1,key)
    local im=flatten(s)
    for x=0,im.width-1 do
      assert(pc.rgbaA(im:getPixel(x,12))==255,key..' wheel contact')
      if not body then assert(pc.rgbaA(im:getPixel(x,127))==0,key..' outer edge') end
    end
    if body then
      for it in im:pixels() do assert(pc.rgbaA(it())==255,key) end
      app.command.FlattenLayers()
      app.command.ColorQuantization{ui=false,withAlpha=false,maxColors=256,algorithm='octree'}
      app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgba'}
    end
    s:saveCopyAs(runtime..key..'.png');s:close()
  end
end
local function author(name,m)
  local p=getProfile(name)
  local density=p.scale*.062
  local top=math.huge
  for _,v in ipairs(p.road) do top=min(top,max(0,v)) end
  local site=app.open(root..name..'-site.aseprite')
  local ground=Image(site.layers[3]:cel(1).image)
  local groundPos=site.layers[3]:cel(1).position
  top=groundPos.y
  local function sample(x,y)
    if x<groundPos.x or x>=groundPos.x+ground.width or y<top or y>=top+ground.height then return 0 end
    return ground:getPixel(x-groundPos.x,y-top)
  end
  site:close()
  local body=baseMaster(name,'body',1536,3)
  local faces=rgba(body.width,body.height)
  -- The native terrain-only cel has already removed the rider and controls.
  -- Each registered bench retains its upright joints at the same world size
  -- as in the photographed course. Depth offsets stagger the exposed ledges.
  for _,b in ipairs(m.body) do
    local x0,x1,y0,y1,dx,dy=table.unpack(b)
    local w,h=floor((x1-x0)/density),floor((y1-y0)/density)
    for j=0,h-1 do for i=0,w-1 do
      local sx=x0+floor(i*density)
      local sy=y0+floor(j*density)
      local c=sample(sx,sy)
      if pc.rgbaA(c)>0 then
        -- Stop the insert inside the rock. No silhouette from one route can
        -- masquerade as a second riding line on a different route.
        local inset=sy-p.road[sx+1]-6
        local clearance=min(i*.9,w-i-1,j+(i%213)*.035,h-j-1,inset/density)
        local k=feather(clearance/29)
        if k>0 then faces:drawPixel((dx+i)%faces.width,(dy+j)%faces.height,alpha(c,k)) end
      end
    end end
  end
  add(body,m.strata,faces)
  body:saveAs(root..name..'-body.aseprite');body:close()
  local ledge=baseMaster(name,'ledge',1536,4)
  local rim=flatten(ledge)
  local chips=rgba(ledge.width,ledge.height)
  for _,bank in ipairs(m.edge) do
    local x0,x1,dx=table.unpack(bank)
    local w=floor((x1-x0)/density)
    for i=0,w-1 do
      local x=dx+i
      if x>=ledge.width then break end
      local sx=x0+floor(i*density)
      for y=8,115 do
        local baseAlpha=pc.rgbaA(rim:getPixel(x,y))
        if baseAlpha>0 then
          local d=y-8
          local c=sample(sx,p.road[sx+1]+floor((d+4)*density))
          local inset=min(i,w-i-1)
          local strength=feather(inset/18)*feather((y-8)/6)*baseAlpha/255
          if pc.rgbaA(c)*strength>0 then chips:drawPixel(x,y,alpha(c,strength)) end
        end
      end
    end
  end
  add(ledge,m.tread,chips)
  ledge:saveAs(root..name..'-ledge.aseprite');ledge:close()
end
for name,m in pairs(themes) do if not app.params.theme or app.params.theme==name then
  if app.params.export=='yes' then export(name) else author(name,m) end
end end
