require('dotenv').config();
const cloudinary = require('cloudinary').v2;

cloudinary.config({ 
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME, 
  api_key: process.env.CLOUDINARY_API_KEY, 
  api_secret: process.env.CLOUDINARY_API_SECRET 
});

async function uploadImages() {
  try {
    const res1 = await cloudinary.uploader.upload('c:\\Users\\chinh\\Documents\\eduMapBE\\be\\src\\assets\\rule_season_1.png', { folder: 'badminton' });
    console.log('Rule Season 1 URL:', res1.secure_url);

    const res2 = await cloudinary.uploader.upload('c:\\Users\\chinh\\Documents\\eduMapBE\\be\\src\\assets\\champion_img.jfif', { folder: 'badminton' });
    console.log('Champion Img URL:', res2.secure_url);
  } catch (error) {
    console.error('Error uploading images:', error);
  }
}

uploadImages();
