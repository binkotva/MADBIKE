-- Run from the Mad Bike project root in Aseprite batch mode. The native file
-- has one material per layer and eight timed cels; export its frames horizontally.
local width, height = 48, 28
local function round(value) return math.floor(value + .5) end
local function rgba(hex, opacity)
  return app.pixelColor.rgba((hex >> 16) & 255, (hex >> 8) & 255, hex & 255, round(opacity * 255))
end

-- Each mask has a dark, local-colour and sunlit cluster. The leaf and needles
-- have three different exposures as they turn over in flight.
local marks = {
  grain  = {{"23","1"}},
  grit   = {{"122","231","11"}},
  pebble = {{"0230","2332","1222","0110"}},
  shale  = {{"00233","02321","11100"}},
  ice    = {{"0003","0032","0322","0221","0100"}},
  flake  = {{"02","32","10"}},
  drop   = {{"03","22","11"}},
  lump   = {{"0230","2322","1221","0100"}},
  needle = {{"0003","0020","0200","1000"},{"1223"},{"30","20","02"}},
  sprig  = {{"00003","03020","02200","02000","10000"},{"00300","02320","11000"},{"1300","0220","0021"}},
  leaf   = {{"00030","02322","23321","12210","11000"},{"0033","0221","1210"},{"01300","12330","02222","00111"}},
  cinder = {{"030","221","120"},{"12","20"},{"23","12"}},
  rubber = {{"120","021","001"},{"112"},{"21","10"}},
  seed   = {{"0003","0022","0010","0100"},{"1123"},{"320","011"}},
}
-- Pixelated lobes occupy only the start of a dissipating puff. Strong contact
-- breaks into separate wisps, the last two exposures have loose specks only.
local puff = {
  {"0022","0233","1221"},
  {"0022000","0233200","1222332","0112211"},
  {"0022000000","0233220200","2222222330","0122222221","0011011100"},
  {"002220000000","022332000220","122223203332","011222200222","001110000110"},
  {"002220000000","022232000220","122222000222","011210000011"},
  {"00220000000","02222000022","01110000010"},
  {"02200002","01000000"},
  {"200002"},
}

-- Sand rolls out close to the shelf; loose ash lifts in overlapping curls.
local sand = {
  {"00223","12331"},
  {"002222000","023333222","112222211"},
  {"0002220000000","0233322220000","2233332222332","0112222112211"},
  {"000222000000000000","023333200002220000","223332222023332233","112222222112222211"},
  {"0022220000000000000","0233322000002220000","1222222000023222222","0111221000012221100"},
  {"002220000000000000","022222000000222200","011221000001122000"},
  {"022200000000220","011100000000010"},
  {"22000000002"},
}
local ash = {
  {"022","231","110"},
  {"00220","02320","12211","01200"},
  {"002220000","023322000","122220200","012002320","000001210"},
  {"0022200000","0233320000","0222220000","0012100220","0000002322","0000001121"},
  {"00222000000","02232200000","01222100000","00010000020","00000000232","00000000121"},
  {"022200000","122100000","001000000","000000022","000000011"},
  {"02200000","01000000","00000020"},
  {"200002"},
}

-- Powder rolls over itself before it separates. Water leaves a thin, broken
-- fan with daylight between the droplets even at maximum exposure.
local powder = {
  {"00023","02233","12221"},
  {"00220000","02332000","23333223","01222221"},
  {"000220000000","002332002200","023333223322","233333233332","012222212211"},
  {"000222000000000","002333200002200","023332200023320","233332203333322","012221000122211"},
  {"002220000000000","023332000022000","233322000233200","012210000122202"},
  {"00222000000002","02332200002200","01221000012100"},
  {"002200000020","012000000001"},
  {"020000002"},
}
local spray = {
  {"0003","0232","1211"},
  {"0300000","0220023","0022231","0002110"},
  {"03000000000","00200000300","00022000220","00001220012","00000012001"},
  {"020000000003000","002300000000200","000020002000000","000000200020002","000000010000010"},
  {"020000000000003","000300000020000","000020000000020"},
  {"0200000000000","0000020000003","0000000000010"},
  {"20000000002","00002000000"},
  {"20000001"},
}

-- Particle parameters: mask, horizontal travel, arc height and optional delay
-- in exposures. Light leaves/ash drift after the crest, stone falls promptly.
local materials = {
  { name='Cedar litter', color={0x494239,0x92814c,0xc9b96d}, mist={0x635447,0x947b5e,0xb59e76}, haze=.32,
    bits={{'sprig',30,11},{'grit',16,6},{'needle',37,15,1},{'grain',23,4,2}} },
  { name='Powdered sandstone', color={0x974c35,0xdb8a4a,0xf5bb75}, mist={0xa55e45,0xd58c5b,0xf4b879}, haze=.78, plume=sand,
    bits={{'grain',35,8},{'grain',24,12,1},{'grit',13,5},{'grain',30,5,2}} },
  { name='Pass frost and slate', color={0x405980,0xaccbf0,0xfff6dc}, mist={0x7498c5,0xd2e2f4,0xfff3d5}, haze=.85, drift=2, plume=powder,
    bits={{'shale',27,9},{'flake',33,16,1},{'flake',19,8},{'grain',35,7,2}} },
  { name='Saltwater on shore slate', color={0x436873,0x96c6c7,0xe4f6ed}, mist={0x537e8d,0xa6d4d6,0xe8f8ee}, haze=.80, plume=spray,
    bits={{'drop',24,15},{'drop',34,10,1},{'grain',17,6},{'grain',30,5,2}} },
  { name='Quarry chips', color={0x58534e,0xa9a18c,0xe2d6b1}, mist={0x796f64,0xa99e8a,0xcdbda1}, haze=.32,
    bits={{'pebble',23,12},{'shale',31,16,1},{'grit',16,6},{'grain',36,9,2}} },
  { name='Basalt ash', color={0x423d47,0x827676,0xb79c89}, mist={0x514951,0x7a7076,0xa59997}, haze=.67, drift=5, plume=ash,
    bits={{'cinder',24,13},{'cinder',34,15,1},{'grain',19,7,1},{'cinder',27,10,2}} },
  { name='Dry leaves', color={0x774934,0xc08237,0xf2b255}, mist={0x665142,0x9e7957,0xc2986a}, haze=.24, drift=5,
    bits={{'leaf',29,13},{'grit',15,5},{'leaf',36,17,2}} },
  { name='Viaduct tyre grit', color={0x3d485a,0x808995,0xb7b9be}, mist={0x526174,0x8794a4,0xb3bdc7}, haze=.38,
    bits={{'rubber',21,5},{'grit',16,6,1},{'grain',27,4,2}} },
  { name='Blue ice', color={0x315c88,0x8fd1ea,0xf2fffc}, mist={0x719fc0,0xaed8e7,0xe3f6f5}, haze=.58,
    bits={{'ice',29,15},{'flake',35,9,1},{'ice',19,10,1},{'grain',25,5,2}} },
  { name='Ridge grass', color={0x67543e,0xa38a50,0xe6c17e}, mist={0x867065,0xb39276,0xdcb990}, haze=.38, drift=2,
    bits={{'seed',31,12},{'lump',17,6},{'needle',36,13,1},{'seed',22,8,2}} },
}
local function stamp(image, x, y, mask, palette, opacity)
  for dy,row in ipairs(mask) do
    for dx=1,#row do
      local shade=tonumber(row:sub(dx,dx))
      local px,py=round(x)+dx-1,round(y)+dy-1
      if shade>0 and px>=0 and px<width and py>=0 and py<height then
        image:drawPixel(px,py,rgba(palette[shade],opacity))
      end
    end
  end
end

local sprite=Sprite(width,height*#materials,ColorMode.RGB)
for i=2,8 do sprite:newEmptyFrame() end
for i=1,8 do sprite.frames[i].duration=.060 end
local tag=sprite:newTag(1,8)
tag.name='Contact to settle'
for row,m in ipairs(materials) do
  local layer=row==1 and sprite.layers[1] or sprite:newLayer()
  layer.name=m.name
  for frame=0,7 do
    local image=Image(width,height,ColorMode.RGB)
    local t=frame/7
    local mistX=41-30*(1-(1-t)^1.4)
    local mistY=22-(4+(m.drift or 0))*t
    local wisp=(m.plume or puff)[frame+1]
    stamp(image,mistX-#wisp[1]/2,mistY-#wisp,wisp,
      m.mist,m.haze*(1-.69*t))
    for i,bit in ipairs(m.bits) do
      local delay=bit[4] or 0
      if frame>=delay then
        local age=(frame-delay)/(7-delay)
        local eased=1-(1-age)^1.25
        local x=42-bit[2]*eased
        local y=23-bit[3]*4*age*(1-age)-(m.drift or 0)*age
        local variants=marks[bit[1]]
        local mask=variants[(math.floor((frame-delay)/2)+i-1)%#variants+1]
        local opacity=1-.78*math.max(0,(age-.68)/.32)
        stamp(image,x-#mask[1]/2,y-#mask+1,mask,m.color,opacity)
      end
    end
    sprite:newCel(layer,frame+1,image,Point(0,(row-1)*height))
  end
end
sprite:saveAs('assets-source/redesign/wheel-contact.aseprite')
sprite:close()
