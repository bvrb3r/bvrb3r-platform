import sharp from "sharp";
export type PhotoOptions={square:boolean;mono:boolean};
export async function preparePhoto(input:Buffer,options?:PhotoOptions){
  const image=sharp(input,{limitInputPixels:32000000}).rotate();
  if(options?.mono)image.grayscale();
  if(options?.square){
    const meta=await image.metadata();
    const side=Math.min(meta.width,meta.height,1600);
    image.resize(side,side,{fit:"cover",position:"centre"});
  }
  else image.resize({width:1600,withoutEnlargement:true});
  return image.webp().toBuffer();
}
