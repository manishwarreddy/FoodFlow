const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  getUsers,
  getUserById,
  updateUser,
  updateUserRole,
  deleteUser,
} = require("../controllers/userController");

const router = express.Router();

// Keep this specific route before /:id so "profile" is not treated as an ID.
router.get("/profile", protect, (req, res) =>
  res.status(200).json({
    user: {
      id: req.user._id.toString(),
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
  })
);

router.get("/", protect, authorize("admin"), getUsers);
router.get("/:id", protect, getUserById);
router.put("/:id/role", protect, authorize("admin"), updateUserRole);
router.put("/:id", protect, updateUser);
router.delete("/:id", protect, authorize("admin"), deleteUser);

module.exports = router;
