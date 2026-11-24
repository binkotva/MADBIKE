-- Native terrain masters derived from four original studies supplied by the lead.
-- Exact source identities and hashes: terrain-sources/sources.json. Their broken planes follow light from
-- upper left. No mirrored tiles, polygon overlays or artificial grain.
local pc=app.pixelColor
local W,H=1536,768
local themes={
 {name='forest',source='forest-schist',cool={.86,.97,.86},sun={.93,.97,.80},offset=0},
 {name='canyon',source='red-sandstone',cool={.95,.98,1.10},sun={.96,1.04,1.14},offset=0},
 {name='glacier',source='glacial-gneiss',cool={.90,1.00,1.08},sun={.92,1.00,1.08},offset=0},
 {name='volcanic',source='glacial-gneiss',cool={.65,.59,.62},sun={.78,.62,.56},offset=309,basalt=true},
 {name='alpine',source='illuminated-cliff',cool={.72,1.10,1.10},sun={.91,.98,1.05},offset=0},
 {name='coast',source='illuminated-cliff',cool={.83,1.12,.90},sun={1.00,1.06,.96},offset=213},
 {name='quarry',source='illuminated-cliff',cool={.89,1.10,.94},sun={1.00,1.02,.96},offset=571,quarried=true},
 {name='autumn',source='forest-schist',cool={1.07,.98,.79},sun={1.08,.99,.72},offset=419},
 {name='dawn',source='forest-schist',cool={.97,.90,1.05},sun={1.14,1.02,.93},offset=817},
}
local function clamp(v) return math.max(0,math.min(255,math.floor(v+.5))) end
local function error(a,b)
 local r=pc.rgbaR(a)-pc.rgbaR(b);local g=pc.rgbaG(a)-pc.rgbaG(b);local bb=pc.rgbaB(a)-pc.rgbaB(b)
 return r*r+g*g+bb*bb
end
local function seam(width,height,cost)
 local prev,parents={},{}
 for x=0,width-1 do prev[x]=cost(x,0) end
 for y=1,height-1 do
  local row={};parents[y]={}
  for x=0,width-1 do
   local best=x
   for k=math.max(0,x-1),math.min(width-1,x+1) do if prev[k]<prev[best] then best=k end end
   row[x]=prev[best]+cost(x,y);parents[y][x]=best
  end
  prev=row
 end
 local x=0;for k=1,width-1 do if prev[k]<prev[x] then x=k end end
 local path={};for y=height-1,0,-1 do path[y]=x;if y>0 then x=parents[y][x] end end
 return path
end
for _,t in ipairs(themes) do if not app.params.theme or app.params.theme==t.name then
 local input=app.open('assets-source/redesign/terrain-sources/'..t.source..'.png')
 local original=Image(input.spec);original:drawSprite(input,1)
 local sw,sh=original.width,original.height
 local full=Image(sw,sh,ColorMode.RGB)
 local cold=Image(W,H,ColorMode.RGB);local warm=Image(W,H,ColorMode.RGB)
 for y=0,sh-1 do for x=0,sw-1 do
  local p=original:getPixel(x,y);local rgb={pc.rgbaR(p),pc.rgbaG(p),pc.rgbaB(p)}
  if t.quarried then
   -- Quarry faces are mineral grey; suppress olive growth and lilac bedding
   -- while retaining the original dimensional breaks and sunlight direction.
   local v=rgb[1]*.3+rgb[2]*.5+rgb[3]*.2
   local olive=rgb[1]<rgb[2]*1.26 and rgb[2]>rgb[3]*1.25
   local neutral=olive and .95 or .48
   for n=1,3 do rgb[n]=rgb[n]*(1-neutral)+v*neutral end
  end
  if t.basalt then
   -- Ice veins become dark mineral fractures; blue glacial ice cannot remain in lava country.
   local ice=math.max(0,math.min(1,(rgb[3]-rgb[1]-12)/60))
   local v=rgb[1]*.3+rgb[2]*.5+rgb[3]*.2
   rgb={rgb[1]*(1-ice)+v*.66*ice,rgb[2]*(1-ice)+v*.63*ice,rgb[3]*(1-ice)+v*.68*ice}
  end
  local sun=math.max(0,math.min(1,(rgb[1]-rgb[3]-8)/65))
  local c,q={},{}
  for n=1,3 do c[n]=clamp(rgb[n]*t.cool[n]);q[n]=clamp(rgb[n]*(t.cool[n]*(1-sun)+t.sun[n]*sun)) end
  full:drawPixel(x,y,pc.rgba(q[1],q[2],q[3],255))
  if x<W and y<H then
   cold:drawPixel(x,y,pc.rgba(c[1],c[2],c[3],255))
   if sun>0 then warm:drawPixel(x,y,pc.rgba(q[1],q[2],q[3],255)) end
  end
 end end
 -- Irregular minimum-error cut follows real stone boundaries, not a blurred join.
 local ox,oy=sw-W,sh-H
 assert(ox>0 and oy>0,'source needs overlap around the final tile')
 local sx=seam(ox,sh,function(x,y) return error(full:getPixel(x,y),full:getPixel(W+x,y)) end)
 local joined=Image(W,sh,ColorMode.RGB)
 for y=0,sh-1 do for x=0,W-1 do joined:drawPixel(x,y,full:getPixel(x<ox and x<=sx[y] and x+W or x,y)) end end
 local sy=seam(oy,W,function(y,x) return error(joined:getPixel(x,y),joined:getPixel(x,H+y)) end)
 local result=Sprite(W,H,ColorMode.RGB)
 result.layers[1].name='Dimensional '..t.source..' - reflected light';result:newCel(result.layers[1],1,cold)
 local l=result:newLayer();l.name='Sunlit mineral faces - '..t.name;result:newCel(l,1,warm)
 local patch=Image(W,H,ColorMode.RGB)
 for y=0,H-1 do for x=0,ox-1 do if x<=sx[y] then patch:drawPixel(x,y,joined:getPixel(x,y)) end end end
 l=result:newLayer();l.name='Vertical irregular stone joint';result:newCel(l,1,patch)
 patch=Image(W,H,ColorMode.RGB)
 for x=0,W-1 do for y=0,oy-1 do if y<=sy[x] then patch:drawPixel(x,y,joined:getPixel(x,H+y)) end end end
 l=result:newLayer();l.name='Horizontal irregular stone joint';result:newCel(l,1,patch)
 -- Different chapters start in different parts of the formation. Move every
 -- editable layer identically, wrapping pixel-for-pixel to preserve the join.
 if t.offset~=0 then for _,layer in ipairs(result.layers) do
  local cel=layer:cel(1);local src=Image(W,H,ColorMode.RGB);src:drawImage(cel.image,cel.position)
  local shifted=Image(W,H,ColorMode.RGB)
  for y=0,H-1 do for x=0,W-1 do shifted:drawPixel(x,y,src:getPixel((x+t.offset)%W,y)) end end
  cel.image=shifted;cel.position=Point(0,0)
 end end
 result:saveAs('assets-source/redesign/terrain/'..t.name..'.aseprite')
 print(t.name..': authored from '..t.source)
 result:close();input:close()
end end
