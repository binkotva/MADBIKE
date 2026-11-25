local root='assets-source/environment-2026-11-25/'
for _,name in ipairs({'forest','canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}) do if not app.params.theme or app.params.theme==name then
  local s=app.open(root .. name .. '.aseprite')
  assert(s.width==768 and s.height==480 and #s.layers==7)
  local native=Image(s.spec)
  native:drawSprite(s,1)
  app.command.FlattenLayers()
  app.command.ColorQuantization{ui=false,withAlpha=true,maxColors=256,algorithm='octree'}
  app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgba'}
  -- Quantisation may share a near-opaque tread entry with an opaque
  -- wall pixel. Keep the world-facing rock opaque against the scenery.
  local palette=s.palettes[1]
  local repair={}
  for i=0,#palette-1 do
    local c=palette:getColor(i)
    if c.alpha<255 then
      local best,bestError=nil,math.huge
      for j=0,#palette-1 do
        local p=palette:getColor(j)
        if p.alpha==255 then
          local error=(c.red-p.red)^2+(c.green-p.green)^2+(c.blue-p.blue)^2
          if error<bestError then best,bestError=j,error end
        end
      end
      repair[i]=assert(best)
    end
  end
  local cel=s.cels[1]
  local image=cel.image
  -- Quantization trims rows of transparent sky above the silhouette; pixel
  -- coordinates here are cel-local. Restore true source opacity at both the
  -- tires and the deep face while preserving the hand-blended rubble apron.
  for pixel in image:pixels() do
    local index=repair[pixel()]
    if index~=nil then
      local p=native:getPixel(pixel.x+cel.position.x,pixel.y+cel.position.y)
      if app.pixelColor.rgbaA(p)==255 then pixel(index) end
    end
  end
  s:saveCopyAs('src/scenery/environment-2026-11-25/'..name..'.png')
  print(name,s.width,s.height,'indexed256 runtime; fullRGB native retained')
  s:close()
end end
