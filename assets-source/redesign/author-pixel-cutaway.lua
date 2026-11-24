-- Authored pixel clusters, not photographic material or stochastic noise.
-- Native grid: 512 x 24. Row zero is the collision contact. Bottom rows are quiet body.
local themes={
 forest={'231f24','121a1d','44302b','70472e','9c683d','365533','7ea63c','c5da67','roots'},
 canyon={'2e2025','201b21','57302c','8b442b','bd6935','ba7939','e6a64f','ffe18a','sand'},
 alpine={'222632','151b29','39404e','545d6b','7c8a96','647e95','9cb8c5','eef2db','ice'},
 coast={'20282b','141e24','39423e','5a6250','8b9166','526a48','849854','c0c783','stone'},
 quarry={'25272b','171e26','42434a','62646b','92918c','777971','aaa58c','ded4ad','stone'},
 volcanic={'241f2a','141824','3e2d36','62403c','945243','704d47','a77651','dba16e','basalt'},
 autumn={'292028','171b24','49312e','765036','a77b48','8a7336','bea34a','e5ce76','roots'},
 glacier={'1e2836','111c2b','2e4558','46677b','7297a7','6396aa','a0ccd5','e0eeeb','ice'},
 dawn={'29232f','181b29','493a42','73554d','a27b60','5f6944','9c9d60','d6c789','roots'},
}
local pc=app.pixelColor
local function color(hex) return pc.rgba(tonumber(hex:sub(1,2),16),tonumber(hex:sub(3,4),16),tonumber(hex:sub(5,6),16),255) end
for name,p in pairs(themes) do
 if not app.params.theme or app.params.theme==name then
 local s=Sprite(512,24,ColorMode.RGB)
 local pal={};for i=1,8 do pal[i]=color(p[i]) end
 local function layer(name)
  local l=s:newLayer();l.name=name
  local im=Image(512,24,ColorMode.RGB);local cel=s:newCel(l,1,im)
  return cel.image
 end
 local function rect(im,x,y,w,h,c)
  for yy=y,y+h-1 do for xx=x,x+w-1 do
   if yy>=0 and yy<24 then im:drawPixel(xx%512,yy,pal[c]) end
  end end
 end
 s.layers[1].name='Quiet cutaway body';local body=s.cels[1].image
 rect(body,0,0,512,24,1)
 local function stamp(im,x,y,rows)
  for j,row in ipairs(rows) do for k=1,#row do
   local c=tonumber(row:sub(k,k));if c then rect(im,x+k-1,y+j-1,1,1,c) end
  end end
 end
 local soil=layer('Connected soil and stone clusters')
 -- Individually drawn broken clods: broad shoulders, facets, torn undersides.
 local clods={
  {'333333333333333333','344444443344444433','344555444444444443','334555444434444433','..34444433334433..','..3344433...333...','...3333......3....'},
  {'3333333333333','3344444444333','3455444444443','3455544344443','3344443334433','.334443.3333.','..34433..33..','..3333.......','...33........'},
  {'3333333333333333333333','3444443334444444444333','3445444444455544444433','3344444444455444433333','..33444433344444333...','...334433..344333.....','....3333...3333......'},
  {'3333333333','3444444433','3455444443','3444434443','3344433443','.3443.3333','.3333..33.','..33......'}
 }
 local x=0;local n=1
 while x<512 do
  local shape=clods[(n-1)%#clods+1]
  stamp(soil,x,4+(n%3),shape)
  -- Detached chips repeat as deliberate groups, not single-pixel noise.
  if n%3==1 then stamp(soil,x+4,15,{'44.33','33.33','3....'}) end
  x=x+#shape[1]-2;n=n+1
 end
 local inclusions=layer('Material-specific roots and mineral faces')
 local clusters={23,78,126,193,251,308,379,447,489}
 for i,x in ipairs(clusters) do
  if p[9]=='roots' then
   stamp(inclusions,x,8,{'44.....','44..4..','.4444..','.44.44.','..4..4.','..44...','...4...','...33..','....3..'})
  elseif p[9]=='ice' then
   stamp(inclusions,x,8,{'..5555..','.555444.','55444443','.444433.','..433...','...3....'})
  elseif p[9]=='sand' then
   stamp(inclusions,x,8,{'..55555...','.55444444.','4444444433','.44443333.','..333.....'})
  else
   stamp(inclusions,x,8,{'..2555...','.2555442.','25544442.','.244443..','..3333...'})
  end
 end
 local cap=layer('Collision outline and light surface cap')
 -- Only the dark collision row is continuous. No full-width material stripes.
 rect(cap,0,0,512,1,2)
 local caps={
  {'667777777666','677888777776','677777777766','66777777666.','.66677666...','...6666.....'},
  {'666777777777766666','677777788887777766','677777777777777666','6666777777766666..','..6666777766......','......66666.......'},
  {'677777766','778877776','777777766','67777666.','667766...','.666.....'},
  {'666777777777666777766','677778887777777777776','677777777776777887776','66777777666677777766.','..6677666...6677766..','...666.......6666...'}
 }
 local x=0;local n=1
 while x<512 do
  local group=caps[(n-1)%#caps+1]
  -- Soil breaks between groups; snowbanks/moss hang in unequal lobes.
  stamp(cap,x,1,group)
  if p[9]=='roots' and n%3==1 then stamp(cap,x+3,6,{'67.6','66.6','.6..'}) end
  if p[9]=='ice' and n%4==2 then stamp(cap,x+4,5,{'77.6','67..','.6..'}) end
  x=x+#group[1]+({0,2,1,3})[(n-1)%4+1];n=n+1
 end
 -- Preserve a transparent-safe native master, export composite separately.
 s:saveAs('assets-source/redesign/cutaway/'..name..'.aseprite')
 s:close();print(name..': 512x24, 4 semantic pixel layers')
 end
end
