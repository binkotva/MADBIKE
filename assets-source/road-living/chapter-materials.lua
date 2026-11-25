-- Aseprite 1.3.18.6. Run from MADBIKE with --batch --script chapter-materials.lua.
-- Original ImageGen paintings use the owner's attached frame for light and the
-- scale of the rock under the wheels. The native source separates the planted
-- accents, the broad faces, their upper planes and the play surface.
local root = 'assets-source/road-living/'
local runtime = 'src/scenery/road-living/'
local width = 768
local pc = app.pixelColor
local floor, abs, min, max = math.floor, math.abs, math.min, math.max
local materials = {
  -- Body source/crop, surface source, silhouette of the crag below the wheel line.
  {'forest',1,4,216,220,990,3,152,{58,72,79,46,52,68,62,89,113,56,49,82,67,40,57,90,104,67,58}},
  {'canyon',1,226,437,120,1210,161,309,{59,60,42,41,64,64,76,78,56,59,96,102,73,68,46,49,73,71,59}},
  {'coast',1,447,657,185,1110,318,465,{73,68,92,106,71,45,67,83,66,58,92,99,70,41,61,84,68,75,73}},
  {'quarry',1,670,883,310,1190,474,622,{66,66,64,97,97,72,72,52,53,79,79,82,109,109,63,63,43,43,66}},
  {'volcanic',2,4,308,55,1030,631,779,{76,72,59,59,91,87,67,68,103,102,86,68,70,54,65,96,100,78,76}},
  {'autumn',2,318,621,130,1070,788,935,{66,78,85,59,49,74,92,79,79,53,82,96,67,46,60,89,80,71,66}},
  {'city',2,633,935,24,1160,944,1091,{38,38,38,38,40,40,38,38,38,38,38,38,41,41,38,38,38,38,38}},
  {'dawn',2,947,1249,110,1040,1102,1249,{58,64,86,85,67,72,90,94,56,48,52,71,99,97,59,59,78,67,58}}
}
local function read(path)
  local sprite = app.open(path)
  local image = Image(sprite.width,sprite.height,ColorMode.RGB)
  image:drawSprite(sprite,1)
  sprite:close()
  return image
end
local plates = {read(root..'plates/cedar-to-quarry.png'),read(root..'plates/basalt-to-dawn.png')}
local surfaces = read(root..'plates/surface-banks.png')
local function diff(a,b)
  return abs(pc.rgbaR(a)-pc.rgbaR(b))+abs(pc.rgbaG(a)-pc.rgbaG(b))+abs(pc.rgbaB(a)-pc.rgbaB(b))
end
local function seam(length,overlap,cost)
  local prior,paths={},{}
  for i=1,overlap-2 do prior[i]=0 end
  for y=0,length-1 do
    local current,steps={},{}
    for i=1,overlap-2 do
      local low=i
      if prior[i-1] and prior[i-1]<prior[low] then low=i-1 end
      if prior[i+1] and prior[i+1]<prior[low] then low=i+1 end
      steps[i]=low
      current[i]=prior[low]+cost(i,y)+25/min(i,overlap-1-i)
    end
    prior,paths[y]=current,steps
  end
  local k=1
  for i=2,overlap-2 do if prior[i]<prior[k] then k=i end end
  local edge={}
  for y=length-1,0,-1 do edge[y],k=k,paths[y][k] end
  return edge
end
local function sample(source,x0,y0,x1,y1,w,h)
  local image=Image(w,h,ColorMode.RGB)
  local sx,sy=(x1-x0)/w,(y1-y0)/h
  for it in image:pixels() do it(source:getPixel(floor(x0+it.x*sx),floor(y0+it.y*sy))) end
  return image
end
local function tile(patch,h,targetWidth)
  local width=targetWidth or width
  local cut=seam(patch.height,patch.width-width,function(x,y)
    return diff(patch:getPixel(x,y),patch:getPixel(x+width,y))
  end)
  local horizontal=Image(width,patch.height,ColorMode.RGB)
  for it in horizontal:pixels() do
    it(patch:getPixel(it.x<cut[it.y] and it.x+width or it.x,it.y))
  end
  if patch.height==h then return horizontal end
  local v=seam(width,patch.height-h,function(y,x)
    return diff(horizontal:getPixel(x,y),horizontal:getPixel(x,y+h))
  end)
  -- The final few cut positions close the path on the cylinder.
  for x=width-22,width-1 do
    local t=(x-width+22)/21
    v[x]=floor(v[x]*(1-t)+v[0]*t+.5)
  end
  local result=Image(width,h,ColorMode.RGB)
  for it in result:pixels() do it(horizontal:getPixel(it.x,it.y<v[it.x] and it.y+h or it.y)) end
  return result
end
local function layer(s,name,image,first)
  local l=first and s.layers[1] or s:newLayer()
  l.name=name
  if first then s.cels[1].image=image else s:newCel(l,1,image) end
end
local function hex(s)
  return pc.rgba(tonumber(s:sub(1,2),16),tonumber(s:sub(3,4),16),tonumber(s:sub(5,6),16),255)
end
local function dot(im,x,y,color)
  x=floor(x);y=floor(y)
  if x>=0 and y>=0 and x<im.width and y<im.height then im:drawPixel(x,y,color) end
end
local function line(im,x1,y1,x2,y2,col)
  local steps=max(abs(x2-x1),abs(y2-y1),1)
  for i=0,steps do dot(im,x1+(x2-x1)*i/steps+.5,y1+(y2-y1)*i/steps+.5,col) end
end
local function frond(im,x,y,size,bend,shade,mid,light)
  local px,py=x,y
  for i=1,size do
    local t=i/size
    local xx=x+bend*t*t
    line(im,px,py,xx,y-i,mid)
    local leaf=floor(2.7*(1-t)+1)
    if i%2==0 then
      line(im,xx,y-i,xx-leaf,y-i-1,shade)
      line(im,xx,y-i,xx+leaf,y-i-2,light)
    end
    px,py=xx,y-i
  end
end
local function accents(name,im)
  if name=='forest' then
    for _,v in ipairs({{128,12,7},{135,12,9},{494,12,6},{506,12,8},{525,12,5},{708,12,4}}) do
      for j=-1,1 do frond(im,v[1]+j,v[2],v[3]-abs(j)*2,j*5,hex('314338'),hex('617440'),hex('99a65b')) end
    end
  elseif name=='canyon' then
    for _,v in ipairs({{194,11,8},{206,12,5},{574,11,5}}) do
      for j=-2,2 do
        local xx,y=v[1]+j*3,v[2]-v[3]+abs(j)*2
        line(im,v[1],v[2]+1,xx,y,hex('766447'))
        line(im,xx,y+1,xx+j*2,y-1,hex('9e925f'))
        dot(im,xx+j*2+1,y-1,hex('c2ad76'))
      end
    end
  elseif name=='coast' then
    for _,v in ipairs({{78,20},{83,22},{91,20},{97,23},{350,30},{357,31},{652,17},{660,18},{665,17}}) do
      local x,y=v[1],v[2]
      line(im,x-2,y+2,x+2,y+2,hex('525666'))
      line(im,x-1,y,x+2,y+1,hex('aca69d')); dot(im,x,y-1,hex('d5cbb7'))
    end
  elseif name=='quarry' then
    for _,v in ipairs({{97,50,5},{282,38,4},{567,44,6}}) do
      for j=0,v[3]-1 do
        local x,y=v[1]+j*4,v[2]-floor(j*.35)
        line(im,x,y,x-2,y+5,hex('716e78'))
        line(im,x+1,y,x-1,y+4,hex('bab1a1'))
      end
    end
  elseif name=='volcanic' then
    for _,v in ipairs({{144,45,1},{414,38,-1},{620,53,1}}) do
      local x,y,d=v[1],v[2],v[3]
      line(im,x,y,x+d*4,y+4,hex('a04b3f'))
      line(im,x+d*4,y+4,x+d*8,y+5,hex('df7a48'))
      line(im,x+d*8,y+5,x+d*11,y+8,hex('884044'))
      dot(im,x+d*5,y+4,hex('f1af64'))
    end
  elseif name=='autumn' then
    for _,v in ipairs({{58,14},{76,15},{82,12},{94,11},{263,17},{400,13},{539,11},{545,13},{558,15},{565,12},{696,21}}) do
      local x,y=v[1],v[2]
      line(im,x-2,y+1,x+3,y,hex('5f493d')); line(im,x-1,y,x+1,y-2,hex('b45c3c'))
      line(im,x,y,x+3,y-2,hex('c78249')); dot(im,x+1,y-1,hex('e4a95f'))
    end
  elseif name=='city' then
    for _,x in ipairs({48,290,521,699}) do
      for j=0,4 do
        line(im,x+j*3,14,x+j*3+1,17,hex('272b3c'))
        dot(im,x+j*3+1,18,hex('797981'))
      end
    end
  elseif name=='dawn' then
    for _,v in ipairs({{104,11,8},{109,11,6},{287,11,4},{511,11,6},{523,11,8},{652,11,5}}) do
      local x,y,h=v[1],v[2],v[3]
      line(im,x,y,x+3,y-h,hex('94695d'));line(im,x+3,y-h,x+5,y-h-2,hex('dcb174'))
      line(im,x,y,x-3,y-h+3,hex('ac866d'))
      dot(im,x+4,y-h-2,hex('efd096'))
    end
  end
end
local function profile(values,x)
  local step=x*(#values-1)/width
  local index=floor(step)+1
  return floor(values[index]+(values[index+1]-values[index])*(step-floor(step)))
end
local function save(s,name)
  s:saveAs(root..name..'.aseprite')
  s:close()
end
-- Three separately cut geological registers. Join on minimum-error contours
-- in the 56-pixel overlap, including the join that closes the vertical loop.
-- Each register uses a different region and scale of its chapter painting.
local function geologicalBody(m)
  local source=plates[m[2]]
  if m[1]=='city' then return tile(sample(source,m[5],m[3],m[6],m[4],896,362),320) end
  local y0,y1=m[3],m[4]
  local ph=y1-y0
  local crops={
    {m[5],y0,m[6],y1},
    {source.width*.035,y0+ph*.22,source.width*.54,y1-ph*.05},
    {source.width*.57,y0+ph*.08,source.width*.985,y1-ph*.18}
  }
  local broad=m[1]=='coast'
  local targetWidth=broad and 1536 or width
  if broad then
    crops={{120,y0,1688,y1},{28,y0+ph*.28,1456,y1},{331,y0,1750,y1-ph*.20}}
  end
  local offsets=broad and {0,519,1048} or {0,0,0}
  local bands={}
  for k,rect in ipairs(crops) do
    bands[k]=tile(sample(source,rect[1],rect[2],rect[3],rect[4],targetWidth+126,376),376,targetWidth)
  end
  local out=Image(targetWidth,960,ColorMode.RGB)
  for k,band in ipairs(bands) do
    local above=bands[(k+1)%3+1]
    local currentOffset,aboveOffset=offsets[k],offsets[(k+1)%3+1]
    local function currentX(x) return (x+currentOffset)%targetWidth end
    local function aboveX(x) return (x+aboveOffset)%targetWidth end
    local cut=seam(targetWidth,56,function(y,x) return diff(above:getPixel(aboveX(x),320+y),band:getPixel(currentX(x),y)) end)
    for x=targetWidth-18,targetWidth-1 do
      local t=(x-targetWidth+18)/17
      cut[x]=floor(cut[x]*(1-t)+cut[0]*t+.5)
    end
    for y=0,319 do for x=0,targetWidth-1 do
      local c=y<cut[x] and above:getPixel(aboveX(x),y+320) or band:getPixel(currentX(x),y)
      out:drawPixel(x,(k-1)*320+y,c)
    end end
  end
  return out
end
for _,m in ipairs(materials) do if not app.params.theme or app.params.theme==m[1] then
  local name=m[1]
  local body=geologicalBody(m)
  local sprite=Sprite(body.width,body.height,ColorMode.RGB)
  layer(sprite,'Geological face / steel web',body,true)
  -- Keep a separate editable low-saturation shadow glaze. This carries near
  -- rock back under the shelf without adding a painted horizontal depth band.
  local glaze=Image(sprite.spec)
  for it in glaze:pixels() do
    local c=body:getPixel(it.x,it.y)
    local lum=(pc.rgbaR(c)*3+pc.rgbaG(c)*6+pc.rgbaB(c))/10
    local opacity=floor(max(0,90-lum)*.16)
    if opacity>1 then it(pc.rgba(35,39,62,opacity)) end
  end
  layer(sprite,'Recessed planes / cool reflected shade',glaze)
  save(sprite,name..'-body')
  local height=128
  local flat=tile(sample(surfaces,0,m[7],surfaces.width,m[8],866,height),height)
  local shelf=Sprite(width,height,ColorMode.RGB)
  local face,top,details=Image(shelf.spec),Image(shelf.spec),Image(shelf.spec)
  for x=0,width-1 do
    local t=2*math.pi*x/width
    local upper=name=='city' and 10 or floor(7+2*math.sin(t*6)+1.5*math.sin(t*13+.3))
    local lip=name=='city' and 20 or floor(21+4*math.sin(t*3+.7)+3*math.sin(t*8)+2*math.sin(t*19+.2))
    local endY=profile(m[9],x)
    if name~='city' then endY=endY+floor(2*math.sin(t*22)+1.5*math.sin(t*61)) end
    for y=upper,endY do
      local py
      if y<=lip then py=floor(4+(y-upper)*(.27*height-4)/(lip-upper))
      else py=min(height-1,floor(.27*height+(y-lip)*1.1)) end
      local c=flat:getPixel(x,py)
      if y<=lip then top:drawPixel(x,y,c)
      else
        if name~='city' and y>endY-7 then
          local a=floor(255*(endY+1-y)/8)
          c=pc.rgba(pc.rgbaR(c),pc.rgbaG(c),pc.rgbaB(c),a)
        end
        face:drawPixel(x,y,c)
      end
    end
  end
  accents(name,details)
  layer(shelf,'Fractured bank / bridge fascia',face,true)
  layer(shelf,'Worn upper riding plane',top)
  layer(shelf,'Local plants, loose material or tooling',details)
  save(shelf,name..'-ledge')
end end
