-- Add longitude and latitude columns to bookings table for manual location pinning
ALTER TABLE bookings
ADD COLUMN IF NOT EXISTS pinned_longitude NUMERIC(11, 8),
ADD COLUMN IF NOT EXISTS pinned_latitude NUMERIC(10, 8),
ADD COLUMN IF NOT EXISTS location_pinned_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS location_pinned_by UUID REFERENCES auth.users(id);

-- Create index for location queries
CREATE INDEX IF NOT EXISTS idx_bookings_pinned_location 
ON bookings(pinned_latitude, pinned_longitude) 
WHERE pinned_latitude IS NOT NULL AND pinned_longitude IS NOT NULL;

-- Add comment for documentation
COMMENT ON COLUMN bookings.pinned_longitude IS 'Admin-pinned longitude for booking location (manual map pin)';
COMMENT ON COLUMN bookings.pinned_latitude IS 'Admin-pinned latitude for booking location (manual map pin)';
COMMENT ON COLUMN bookings.location_pinned_at IS 'Timestamp when location was manually pinned';
COMMENT ON COLUMN bookings.location_pinned_by IS 'Admin user ID who pinned the location';
