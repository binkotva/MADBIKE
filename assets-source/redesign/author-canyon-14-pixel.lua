-- Red sandstone for course 14. The riding surface registers at row 26.
-- Atlas sections repeat independently: a surface strip and a world-space face.
local W, cap, H = 768, 96, 384
local sprite = Sprite(W, cap + H, ColorMode.INDEXED)
local palette = {
  '000000', '45334b', '583446', '743d49', '93494a', 'ab5548',
  'bd6246', 'd27648', 'df8853', 'ee9c63', 'ffc177', 'ffdc96',
  '845163', 'a36066', 'c47768', 'efa17f', 'b06e50', 'cf9470',
  '574055', 'd8804c', '995044', '683c47', 'ffd18a'
}
local p = Palette(#palette)
for i,hex in ipairs(palette) do
  p:setColor(i-1, Color{ r=tonumber(hex:sub(1,2),16), g=tonumber(hex:sub(3,4),16),
    b=tonumber(hex:sub(5,6),16), a=i == 1 and 0 or 255 })
end
sprite:setPalette(p)
local function sheet(name, initial)
  local layer = initial and sprite.layers[1] or sprite:newLayer()
  layer.name = name
  local image = Image(sprite.spec)
  sprite:newCel(layer, 1, image, Point(0, 0))
  return layer:cel(1).image
end
local function noise(x,y,seed)
  local n = (x * 1619 + y * 31337 + seed * 6971) % 65521
  return ((n * n * 23 + n * 389) % 65521) / 65521
end
local function cut(x,y,periodX,periodY,seed)
  -- Joined, low-frequency erosion planes, with identical shape across the wrap.
  local xx,yy=x/periodX,y/periodY
  local ix,iy=math.floor(xx),math.floor(yy)
  local fx,fy=xx-ix,yy-iy
  local function at(dx,dy) return noise((ix+dx)%(W/periodX),(iy+dy)%(H/periodY),seed) end
  return (at(0,0)*(1-fx)+at(1,0)*fx)*(1-fy) + (at(0,1)*(1-fx)+at(1,1)*fx)*fy
end
local tau=2*math.pi
local function wave(x,n,angle) return math.sin(tau*x*n/W+angle) end
local function worldInk(img,x,y,c) img:drawPixel(x%W,cap+y%H,c) end
local function stripInk(img,x,y,c) if y>=0 and y<cap then img:drawPixel(x%W,y,c) end end
local function polygon(img,ink,c,v)
  local low,high=math.huge,-math.huge
  for i=2,#v,2 do low,high=math.min(low,v[i]),math.max(high,v[i]) end
  for y=math.floor(low),math.ceil(high)-1 do
    local hits={}
    local last=#v-1
    for i=1,#v,2 do
      local x1,y1,x2,y2=v[last],v[last+1],v[i],v[i+1]
      if (y1<=y+.5 and y2>y+.5) or (y2<=y+.5 and y1>y+.5) then
        hits[#hits+1]=x1+(y+.5-y1)*(x2-x1)/(y2-y1)
      end
      last=i
    end
    table.sort(hits)
    for k=1,#hits-1,2 do for x=math.ceil(hits[k]-.5),math.ceil(hits[k+1]-.5)-1 do ink(img,x,y,c) end end
  end
end
local function stamp(img,ink,c,x,y,sx,sy,points)
  local verts={}
  for i=1,#points,2 do
    verts[i],verts[i+1]=x+points[i]*sx,y+points[i+1]*sy
  end
  polygon(img,ink,c,verts)
end
-- Bent beds under the bluff. Some layers are dusky silt while coarse layers
-- catch the sun in vertical ribs. Their corners break along opposing planes.
local wall=sheet('01  Folded sandstone and shaded recesses',true)
local beds={0,37,72,93,147,172,226,263,296,349,384}
local function bend(x)
  return 13*wave(x,1,1.2)+6*wave(x,3,.7)+2.5*wave(x,8,1.8)
end
-- Navajo sandstone cleaves into projecting fins. A steep sunward chisel
-- plane sits beside a broader, cooler return plane in each local joint.
local joints={}
for b=1,10 do
  local row={}
  local shift=math.floor(noise(b,3,2)*37)
  local count=18+math.floor(noise(b,11,7)*11)
  for j=0,count-1 do row[#row+1]=math.floor((j+.42*noise(j,b,2))*W/count) end
  local m={}
  for x=0,W-1 do
    local xx=(x+shift)%W
    local j=#row
    for k=2,#row do if xx<row[k] and xx>=row[k-1] then j=k-1;break end end
    local width=(row[j%#row+1]-row[j])%W
    local u=((xx-row[j])%W)/width
    m[x]={u,width,noise(j,b,31),noise(j,b,43)}
  end
  joints[b]=m
end
local strataRock={1,2,3,4,5,6,7,8,9,10,22}
local strataRose={1,2,3,12,13,5,14,7,15,10,22}
for x=0,W-1 do
  local base=bend(x)
  for y=0,H-1 do
    local taper=cut(x,y,48,32,7)
    local chip=cut(x,y,12,8,3)
    local flex=wave(x,2,.6)*math.sin(y*tau/H+.7)*9+wave(x,4,1.3)*math.cos(y*tau/H*2)*4
    local z=(y-base-flex-12*taper-3*chip)%H
    local bed=1
    while bed<10 and z>=beds[bed+1] do bed=bed+1 end
    local t=(z-beds[bed])/(beds[bed+1]-beds[bed])
    local offset=8*cut(x,y,48,32,16)+2*cut(x,y,8,8,31)
    local j=joints[bed][(x+math.floor(offset+6*t))%W]
    local u,width,depth,slope=j[1],j[2],j[3],j[4]
    local broken=.35+.65*cut(x,y,32,24,73)
    local carve=.65+depth*.7
    local tooth=.45+slope*.25
    -- The broad face and two sides break at different heights, leaving
    -- angled chisel marks and short standing bars of direct sunlight.
    local release=math.max(.1,1-math.max(0,t-.44)*(1.32+slope*.55))
    local block=math.max(0,math.min(1,(u-.13)/.22,(1-u)/.2))*release
    local facet
    if u<.16 then facet=-1.15+.8*u
    elseif u<tooth then facet=-.64+.9*(u-.16)
    elseif u<.85 then facet=.75+.75*(u-tooth)
    else facet=.24-(u-.85)*4 end
    local rocking=cut(x,y,96,64,11)*1.6 + cut(x,y,32,16,13)*.9
    local fracture=cut(x,y,8,8,29)
    local strength=(.22+.78*release)*broken*carve
    local value=3.45+rocking+1.8*facet*strength+block*.6
    -- Fissures have dark inner folds, warm sky-facing breaks and small flakes.
    local fringe=2.8*chip+1.1*fracture
    local depthPx=t*(beds[bed+1]-beds[bed])
    local exposed=cut(x,y,48,32,89)*.6+chip*.4
    if depthPx<fringe+1.8 and exposed>.54 then
      value=value+1.6+1.6*block
    elseif depthPx<fringe+4.2 and exposed>.49 then
      value=value-1.75
    end
    if t>.72 and fracture>.38 and u<.4 then value=value-.75 end
    if u>tooth and u<tooth+.13 and t<.51 and fracture+depth>1.03 then
      value=value+1.1+cut(x,y,8,8,37)*1.2
    end
    local little=cut(x,y,4,4,23)
    value=value+(fracture-.5)*1.35+(little-.5)*.65
    local tone=math.max(1,math.min(11,math.floor(value+.5)))
    local ramp=(bed==3 or bed==7 or rocking<.95) and strataRose or strataRock
    worldInk(wall,x,y,ramp[tone])
  end
end
local flutes=sheet('02  Split ledges and sunward rock planes')
-- These three sections trace the break, the upright face and the chipped top
-- of short projecting shelves. Open stretches between shelves expose the beds.
local ledges={
  {{0,0,9,-2,24,-2,31,-5,54,-5,62,-8,78,-8,73,-3,59,0,38,1,29,4,7,4},
   {24,0,36,0,40,-2,61,-3,59,1,57,3,56,11,53,14,51,8,52,4,38,4,34,8,33,5,24,5},
   {35,-4,54,-5,63,-8,76,-8,74,-7,65,-6,64,-4,47,-3,39,-2,32,-2}},
  {{0,1,9,0,16,-3,42,-3,48,-7,59,-7,55,-3,47,0,19,2,12,5,3,5},
   {12,1,39,0,50,-3,49,1,43,4,40,12,38,12,38,5,22,5,18,7,13,6},
   {12,-2,34,-3,42,-3,48,-7,58,-7,55,-5,48,-5,44,-1,30,-1,23,0,15,0}},
  {{0,-2,7,-3,13,-7,28,-8,31,-12,49,-12,52,-10,48,-8,37,-7,33,-3,23,-2,17,1,4,2},
   {14,-3,29,-5,32,-9,49,-10,46,-4,39,-2,37,5,33,9,33,1,22,2,18,6,14,6},
   {12,-7,27,-8,31,-12,49,-12,50,-11,34,-10,30,-6,19,-6}}
}
local ribs=sheet('03  Fracture lines and reflected light')
local scribes={
  {0,0,3,1,4,9,2,13,4,16,1,25,2,17,-1,14,1,8},
  {0,0,6,1,8,5,13,6,17,13,12,9,6,7,5,3,0,2},
  {0,0,6,-1,9,-4,22,-4,25,-6,34,-6,28,-4,21,-3,11,-3,8,0,0,1}
}
for b=1,10 do
  local xpos=math.floor(noise(b,11,77)*82)
  local k=0
  while xpos<768 do
    k=k+1
    local lift=5+noise(k,b,54)*12
    local yy=beds[b]+bend(xpos)+lift
    local kind=1+math.floor(noise(k,b,4)*3)
    local size=.21+noise(k,b,17)*.41
    local height=.60+noise(k,b,3)*.76
    local f=ledges[kind]
    local honey=noise(k,b,12)>.42
    stamp(flutes,worldInk,honey and 5 or 3,xpos,yy,size,height,f[1])
    stamp(flutes,worldInk,honey and 8 or 5,xpos,yy,size,height,f[2])
    stamp(flutes,worldInk,honey and 10 or 14,xpos,yy,size,height,f[3])
    if honey then stamp(flutes,worldInk,10,xpos+32*size,yy-5*height,size*.5,height*.6,{0,0,10,0,16,-2,25,-2,23,0,14,0,10,2,0,2}) end
    local sx=xpos+53*size+noise(k,b,33)*17
    local sy=yy+3+noise(k,b,13)*14
    local mark=scribes[1+math.floor(noise(k,b,27)*3)]
    stamp(ribs,worldInk,12,sx-2,sy+1,size,height,mark)
    stamp(ribs,worldInk,noise(k,b,2)>.6 and 21 or 4,sx,sy,size,height,mark)
    xpos=xpos+math.floor(66+noise(k,b,57)*87)
  end
end
-- Sand-packed tread, a few low boulders on its rear verge, and an irregular
-- broken lower edge. The front wears into clustered stone instead of a stripe.
local tread=sheet('04  Continuous weathered shoulder')
local function outline(x)
  return 21+math.floor(2*wave(x,3,.6)+wave(x,9,1.7)+1.2*wave(x,17,.2))
end
for x=0,W-1 do
  local top=outline(x)
  local split=30+math.floor(2*wave(x,5,.1)+wave(x,11,.6))
  local foot=43+math.floor(5*wave(x,4,1.5)+3*wave(x,11,1)+2*wave(x,19,2))
  for y=top,foot do
    local grain=cut(x,y,16,8,63)+.38*cut(x,y,4,4,13)
    local c
    if y<split then
      local band=grain+(split-y)*.035
      c=band>1.13 and 11 or band>.85 and 10 or band>.57 and 9 or 8
    else
      local v=grain+.18*(foot-y)/(foot-split)
      c=v>1.06 and 8 or v>.77 and 7 or v>.53 and 6 or 5
    end
    stripInk(tread,x,y,c)
  end
end
local chips=sheet('05  Shale chips and sunlit edges')
local stone={{0,2,3,-1,7,-2,11,-1,13,2,10,3,2,3},
  {3,-1,7,-2,11,-1,9,0,4,1}, {9,0,11,-1,13,2,8,2}}
for i=0,48 do
  local x=math.floor((i+noise(i,0,3)*.7)*W/49)
  local y=outline(x)+2+math.floor(noise(i,0,15)*6)
  local s=.28+noise(i,0,16)^2*.8
  stamp(chips,stripInk,16,x,y,s,s,stone[1])
  stamp(chips,stripInk,22,x,y,s,s,stone[2])
  stamp(chips,stripInk,17,x,y,s,s,stone[3])
end
for i=0,28 do
  local x=math.floor((i+noise(i,2,7)*.7)*W/29)
  local y=31+math.floor(wave(x,5,.1)*2)
  local s=.23+noise(i,1,9)*.38
  stamp(chips,stripInk,6,x,y,s,.55,ledges[2][1])
  stamp(chips,stripInk,9,x,y,s,.5,ledges[2][3])
end
sprite:saveAs('assets-source/redesign/shelves/canyon-14-pixel.aseprite')
