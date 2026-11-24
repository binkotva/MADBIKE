local s=app.open('assets-source/redesign/finish-forest.aseprite')
assert(s.width==96 and s.height==128 and #s.frames==8 and #s.layers==3)
assert(s.layers[1].name=='Silhouette contrast - two pixel charcoal')
for _,f in ipairs(s.frames) do assert(math.abs(f.duration-.1)<.0001) end
app.command.ExportSpriteSheet{ui=false,type=SpriteSheetType.HORIZONTAL,textureFilename='assets-source/redesign/exports/finish-forest.png',dataFilename='assets-source/redesign/exports/finish-forest.json',dataFormat=SpriteSheetDataFormat.JSON_ARRAY,trim=false}
print('REOPEN EXPORT',s.width,s.height,#s.frames,#s.layers)
