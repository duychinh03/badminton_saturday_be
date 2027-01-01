const express = require('express');
const router = express.Router();
const multer = require('multer');
const userController = require('../controllers/userController');
const authMiddleware = require('../middleware/authMiddleware');

const storage = multer.memoryStorage();
const upload = multer({ storage });

router.post('/login', userController.login);
// These two also work before the first password change
router.get('/me', authMiddleware.anyLogin, userController.getMe);
router.put('/change-password', authMiddleware.anyLogin, userController.changePassword);
router.post('/avatar', authMiddleware, upload.single('avatar'), userController.uploadAvatar);

module.exports = router;
