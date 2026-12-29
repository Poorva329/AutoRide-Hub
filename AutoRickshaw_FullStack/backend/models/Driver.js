const mongoose = require("mongoose");

const driverSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },

    photo: {
        type: String,
        required: true
    },

    licenseNumber: {
        type: String,
        required: true,
        unique: true
    },

    phone: {
        type: String,
        required: true
    },

    expiryDate: {
        type: Date,
        required: true
    }
}, {
    timestamps: true
});

module.exports = mongoose.models.Driver ||
    mongoose.model("Driver", driverSchema);