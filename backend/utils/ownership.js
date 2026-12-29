const toIdString = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value.toLowerCase();
  if (typeof value === "object" && value._id) return value._id.toString().toLowerCase();
  return value.toString().toLowerCase();
};

const isOwnerOfRestaurant = (user, restaurant) => {
  if (!user || user.role !== "restaurant_owner" || !restaurant) {
    return false;
  }
  const userId = toIdString(user._id || user.id);
  const ownerId = toIdString(restaurant.owner);
  return Boolean(userId && ownerId && userId === ownerId);
};

const canManageRestaurant = (user, restaurant) => {
  if (!user || !restaurant) return false;
  if (user.role === "admin") return true;
  return isOwnerOfRestaurant(user, restaurant);
};

const getOwnedRestaurantIds = async (userId, RestaurantModel) => {
  const restaurants = await RestaurantModel.find({ owner: userId })
    .select("_id")
    .lean();
  return restaurants.map((restaurant) => restaurant._id);
};

module.exports = {
  toIdString,
  isOwnerOfRestaurant,
  canManageRestaurant,
  getOwnedRestaurantIds,
};
