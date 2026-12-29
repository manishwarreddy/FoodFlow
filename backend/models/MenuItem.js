const mongoose = require("mongoose");

// Define the fields and validation rules for a FoodFlow menu item.
const menuItemSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    price: {
      type: Number,
      required: true,
      min: [Number.MIN_VALUE, "Price must be greater than zero."],
      validate: {
        validator: Number.isFinite,
        message: "Price must be a finite number.",
      },
    },
    category: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    image: {
      type: String,
      trim: true,
      maxlength: 2048,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("MenuItem", menuItemSchema);
