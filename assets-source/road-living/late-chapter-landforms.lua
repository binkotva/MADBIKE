-- Rebuild the two panoramic rock faces and the route crowns in Aseprite.
-- Run from the game directory; optional --script-param theme=city etc.
-- Wall plates were generated from each chapter's gameplay composition. Only
-- foreground rock was requested, so a moving collision contour can crop it.
local root='assets-source/road-living/'
local p=app.pixelColor
local floor,min,max,abs=math.floor,math.min,math.max,math.abs
local function read(path)
  local s=app.open(path)
  local im=Image(s.width,s.height,ColorMode.RGB)
  im:drawSprite(s,1)
  s:close()
  return im
end
local function delta(a,b)
  return abs(p.rgbaR(a)-p.rgbaR(b))+abs(p.rgbaG(a)-p.rgbaG(b))+abs(p.rgbaB(a)-p.rgbaB(b))
end
-- Cut the overlap through neighboring rock of the same colour. Close the
-- vertical seam at the same height where the left and right edges meet.
local function seam(length,overlap,price,anchor)
  local prior,steps={},{}
  for j=1,overlap-2 do prior[j]=(not anchor or j==anchor) and 0 or math.huge end
  for row=0,length-1 do
    local d,from={},{}
    for j=1,overlap-2 do
      local best=j
      if j>1 and prior[j-1]<prior[best] then best=j-1 end
      if j<overlap-2 and prior[j+1]<prior[best] then best=j+1 end
      from[j]=best
      d[j]=prior[best]+price(j,row)+22/min(j,overlap-1-j)
    end
    prior,steps[row]=d,from
  end
  local best=anchor or 1
  if not anchor then for j=2,overlap-2 do if prior[j]<prior[best] then best=j end end end
  local edge={}
  for row=length-1,0,-1 do edge[row],best=best,steps[row][best] end
  return edge
end
local function panorama(src)
  local w,h=1536,640
  local sample=Image(1700,710,ColorMode.RGB)
  for it in sample:pixels() do
    it(src:getPixel(floor(it.x*src.width/sample.width),floor(it.y*src.height/sample.height)))
  end
  local xcut=seam(sample.height,sample.width-w,function(x,y)
    return delta(sample:getPixel(x,y),sample:getPixel(x+w,y))
  end)
  local strip=Image(w,sample.height,ColorMode.RGB)
  for it in strip:pixels() do it(sample:getPixel(it.x<xcut[it.y] and it.x+w or it.x,it.y)) end
  local function cost(y,x) return delta(strip:getPixel(x,y),strip:getPixel(x,y+h)) end
  local free=seam(w,strip.height-h,cost)
  local ycut=seam(w,strip.height-h,cost,free[0])
  local wall=Image(w,h,ColorMode.RGB)
  for it in wall:pixels() do it(strip:getPixel(it.x,it.y<ycut[it.x] and it.y+h or it.y)) end
  return wall
end
local function body(name,source)
  local rock=panorama(source)
  local painted=Image(rock)
  local s=Sprite(rock.width,rock.height,ColorMode.RGB)
  s.layers[1].name=name=='dawn' and 'Cool granite and canyons between slabs' or 'Cold basalt columns and broken cinder'
  local caps=Image(s.spec)
  for it in rock:pixels() do
    local c=it()
    local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
    local highlight=name=='dawn' and r>g*1.13 and g>b*.97 and r>132 or name=='volcanic' and r>b*1.22 and r>80
    if highlight then
      caps:drawPixel(it.x,it.y,painted:getPixel(it.x,it.y))
      it(p.rgba(floor(r*.76),floor(g*.81),floor(b*.92),255))
    end
  end
  s.cels[1].image=rock
  local l=s:newLayer()
  l.name=name=='dawn' and 'Low sun on ledges and grass' or 'Reflected lava light in the basalt joints'
  s:newCel(l,1,caps)
  s:saveAs(root..name..'-body.aseprite')
  s:close()
end
local rims={
  volcanic={{271,462},{327,444},{380,439},{434,428},{498,416},{548,413},{598,404},{648,393},{707,378},{767,366},{821,357},{873,347},{932,337}},
  dawn={{288,365},{368,347},{438,335},{492,326},{542,323},{602,315},{665,308},{721,301},{790,289},{843,275},{910,254},{971,243},{1045,225},{1115,213},{1208,199},{1271,186},{1353,167},{1414,157}},
  glacier={{1090,822},{1120,813},{1160,794},{1190,779},{1214,756},{1235,732},{1262,699},{1291,674},{1325,636},{1351,624},{1393,616},{1420,609},{1460,604},{1500,589},{1540,579}}
}
local function trace(points,x)
  for i=2,#points do
    local a,b=points[i-1],points[i]
    if x<=b[1] then return floor(a[2]+(b[2]-a[2])*(x-a[1])/(b[1]-a[1])) end
  end
  return points[#points][2]
end
local function withAlpha(c,a) return p.rgba(p.rgbaR(c),p.rgbaG(c),p.rgbaB(c),floor(a)) end
local function colour(hex)
  return p.rgba(tonumber(hex:sub(1,2),16),tonumber(hex:sub(3,4),16),tonumber(hex:sub(5,6),16),255)
end
local function steel(im)
  local dark,wear,rust,steel,lit=colour('202333'),colour('4f5060'),colour('876446'),colour('8891a9'),colour('dab27d')
  local function bar(x,y,w,h,c)
    for yy=y,y+h-1 do for xx=x,x+w-1 do im:drawPixel(xx,yy,c) end end
  end
  -- Short sections of expansion joints and riveted lap plates interrupt an
  -- otherwise continuous scuffed iron deck. No web fills the open bridge.
  for _,plate in ipairs({{78,34},{328,23},{613,48}}) do
    local x,w=plate[1],plate[2]
    bar(x,11,2,9,dark);bar(x+2,13,1,7,steel)
    bar(x+w,12,2,8,dark);bar(x+w+2,13,1,7,wear)
    bar(x,18,w,2,dark);bar(x+4,17,w-9,1,wear)
    for _,j in ipairs({4,w-6}) do bar(x+j,22,3,3,dark);bar(x+j,22,2,1,steel) end
  end
  for _,v in ipairs({{89,12,16},{357,11,28},{596,13,19},{658,12,12}}) do
    bar(v[1],v[2],v[3],1,rust);bar(v[1]+2,v[2],floor(v[3]*.35),1,lit)
  end
end
local function rim(name,source)
  local key=root..name..'-ledge.aseprite'
  local s=app.open(key)
  local title=({volcanic='Pitted lava shelf under the riding crust',dawn='Sunlit granite immediately under the wheels',glacier='Wind-scoured windows of exposed blue ice',city='Spliced deck plates, rivets and worn iron'})[name]
  for _,l in ipairs(s.layers) do if l.name==title then s:deleteLayer(l);break end end
  local flat=Image(s.spec);flat:drawSprite(s,1)
  local im=Image(s.spec)
  if name=='city' then
    steel(im)
  else
    local points=rims[name]
    for x=0,s.width-1 do
      local t=x/s.width
      local sx=floor(points[1][1]+(points[#points][1]-points[1][1])*t)
      local sy=trace(points,sx)
      local coverage=min(1,x/38,(s.width-1-x)/52)
      -- Patches of bare ice alternate with the packed snow already in the cap.
      if name=='glacier' then
        local a=max(0,min(1,(x-64)/25,(265-x)/38))
        local b=max(0,min(1,(x-482)/36,(617-x)/29))
        coverage=coverage*max(a,b)
      end
      for y=11,83 do
        local alpha=p.rgbaA(flat:getPixel(x,y))
        local depth=y-11
        local taper=min(1,depth/6,(84-y)/22)
        local c=source:getPixel(sx,sy+floor(depth*(name=='glacier' and .73 or .94)))
        if name=='glacier' then
          local r,g,b=p.rgbaR(c),p.rgbaG(c),p.rgbaB(c)
          if b>r+20 and g>r+10 then im:drawPixel(x,y,withAlpha(c,alpha*taper*coverage*.9)) end
        else
          im:drawPixel(x,y,withAlpha(c,alpha*taper*coverage*.94))
        end
      end
    end
  end
  local l=s:newLayer();l.name=title;s:newCel(l,1,im)
  s:saveAs(key);s:close()
end
for _,name in ipairs({'volcanic','dawn','city','glacier'}) do
  if not app.params.theme or app.params.theme==name then
    local source
    if name=='volcanic' or name=='dawn' then
      source=read(root..name..'-wall-painting.png')
      body(name,source)
    elseif name=='glacier' then source=read(root..'glacier-concept.png') end
    rim(name,source)
  end
end
