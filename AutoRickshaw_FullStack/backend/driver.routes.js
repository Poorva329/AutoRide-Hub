const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

// IMPORTANT: Adjust this path to your actual Driver.js location.
const Driver = require("./models/Driver");

const router = express.Router();

// Create uploads directory if it doesn't exist
const uploadDir = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage configuration
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },

    filename: (req, file, cb) => {
        const uniqueName =
            Date.now() + "-" + Math.round(Math.random() * 1e9);

        cb(null, uniqueName + path.extname(file.originalname));
    }
});

// Accept image files only
const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
        cb(null, true);
    } else {
        cb(new Error("Only image files are allowed"), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024
    }
});

// Register new driver
router.post(
    "/register",
    upload.single("photo"),
    async (req, res) => {
        try {
            const {
                name,
                licenseNumber,
                phone,
                expiryDate
            } = req.body;

            // Validate required fields
            if (!name || !licenseNumber || !phone || !expiryDate) {
                return res.status(400).json({
                    success: false,
                    message: "All driver details are required"
                });
            }

            // Validate photo
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: "Driver photo is required"
                });
            }

            // Check existing driver
            const existingDriver = await Driver.findOne({
                licenseNumber
            });

            if (existingDriver) {
                fs.unlinkSync(req.file.path);

                return res.status(409).json({
                    success: false,
                    message: "Driver already registered"
                });
            }

            // Save driver
            const driver = await Driver.create({
                name,
                photo: `/uploads/${req.file.filename}`,
                licenseNumber,
                phone,
                expiryDate
            });

            return res.status(201).json({
                success: true,
                message: "Driver registered successfully",
                driver
            });

        } catch (error) {
            console.error("Driver registration error:", error);

            if (req.file && fs.existsSync(req.file.path)) {
                fs.unlinkSync(req.file.path);
            }

            return res.status(500).json({
                success: false,
                message: error.message
            });
        }
    }
);

module.exports = router;