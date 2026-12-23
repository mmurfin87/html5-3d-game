// One tick of weather falling on a single vehicle.
export function snowfall(weather, snow, dt, rate, climateRate = 1, hour = 14, road = 0, extension = 0, stats) {
  snow.fall(weather.step(dt, rate, climateRate, hour, road, extension), extension, rate, climateRate, stats);
}
