-- Restore the uninterrupted alpine painting and the clear upper sky designed
-- for the four independent clouds. The editable layout shows them at time 0.
local landscape=app.open('public/art/pixel-v6/environments/forest-background.png')
local panorama=Sprite(landscape.width,landscape.height,ColorMode.RGB)
local base=panorama.layers[1]
base.name='Continuous alpine ravine'
panorama:newCel(base,1,landscape.cels[1].image:clone(),Point(0,0))
landscape:close()

local sky=panorama:newLayer()
sky.name='Clear upper sky for drifting banks'
local haze=Image(panorama.width,96,ColorMode.RGB)
for y=0,haze.height-1 do
  local amount=math.max(0,math.min(1,(y-67)/28))
  local opacity=math.floor(255*(1-amount*amount*(3-2*amount))+.5)
  local pixel=app.pixelColor.rgba(53+math.floor(y*.238),128+math.floor(y*.154),224-math.floor(y*.065),opacity)
  for x=0,haze.width-1 do haze:drawPixel(x,y,pixel) end
end
panorama:newCel(sky,1,haze,Point(0,0))

local clouds=app.open('src/scenery/forest-clouds.webp')
local cloudLayer=panorama:newLayer()
cloudLayer.name='Drifting cloud banks (runtime positions at rest)'
panorama:newCel(cloudLayer,1,clouds.cels[1].image:clone(),Point(126,0))
cloudLayer.isVisible=false
clouds:close()
panorama:saveAs('assets-source/ravine/ravine-panorama.aseprite')
