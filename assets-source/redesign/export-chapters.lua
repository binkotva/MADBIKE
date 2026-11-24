local root='assets-source/redesign/'
for _,name in ipairs({'canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}) do
 for _,part in ipairs({'background','near'}) do
  if not app.params.plane or app.params.plane==name..'-'..part then
   local s=app.open(root..'environments/'..name..'-'..part..'.aseprite')
   local layers=(name=='coast' and part=='background') and 1 or 2
   assert(#s.layers==layers and s.layers[layers]:cel(1) and #s.frames==1)
   s:saveCopyAs(root..'exports/environments/'..name..'-'..part..'.webp');s:close()
  end
 end
 if not app.params.plane then
  local m=app.open(root..'environments/'..name..'-motion.aseprite')
  assert(#m.frames==16 and #m.layers[1].cels==16 and #m.tags==1)
  app.command.ExportSpriteSheet{ui=false,type=SpriteSheetType.VERTICAL,textureFilename=root..'exports/environments/'..name..'-motion.png',dataFilename=root..'exports/environments/'..name..'-motion.json',dataFormat=SpriteSheetDataFormat.JSON_ARRAY,trim=false}
  m:close()
 end
end
