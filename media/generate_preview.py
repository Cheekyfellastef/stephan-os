from PIL import Image, ImageDraw
import math

# Create image at nice viewing size
width, height = 800, 250
img = Image.new('RGB', (width, height))
draw = ImageDraw.Draw(img)
pixels = img.load()

# Deep space gradient background with visible variation
for y in range(height):
    for x in range(width):
        # Radial gradient from center
        dist = math.sqrt((x-width/2)**2 + (y-height/2)**2)
        norm_dist = dist / 400

        # Dark blue space with visible gradient
        base_r = int(8 * (1 - norm_dist))
        base_g = int(10 * (1 - norm_dist))
        base_b = int(30 + 25 * (1 - norm_dist))

        pixels[x, y] = (base_r, base_g, base_b)

# Bright stars with glow effect
stars = [
    (80, 40), (220, 60), (400, 30), (580, 45),
    (150, 100), (320, 80), (500, 110), (700, 95),
    (100, 160), (380, 140), (600, 180), (750, 200)
]
for sx, sy in stars:
    # Star glow
    for r in range(3, 0, -1):
        alpha = max(0.3, 0.9 * (r/3))
        for angle in range(0, 360, 20):
            rad = math.radians(angle)
            gx = int(sx + r * math.cos(rad))
            gy = int(sy + r * math.sin(rad))
            if 0 <= gx < width and 0 <= gy < height:
                r, g, b = pixels[gx, gy]
                pixels[gx, gy] = (
                    min(255, int(r + 60*alpha)),
                    min(255, int(g + 70*alpha)),
                    min(255, int(b + 80*alpha))
                )

# Earth atmosphere glow at bottom (much more visible)
for y in range(height - 30, height):
    progress = (y - (height - 30)) / 30
    glow_intensity = 1 - progress

    r = int(0 + 20 * glow_intensity)
    g = int(50 + 100 * glow_intensity)
    b = int(100 + 155 * glow_intensity)

    for x in range(width):
        # Add some variation along the horizon
        wave = math.sin(x / 50) * 0.1
        pixels[x, y] = (
            max(0, r + int(wave * 20)),
            max(0, g + int(wave * 30)),
            max(0, b + int(wave * 40))
        )

# Earth curve silhouette line at bottom
for x in range(width):
    glow = 0.5 + 0.5 * math.sin(x / 80)
    pixels[x, height-1] = (
        int(glow * 30),
        int(glow * 70),
        int(glow * 120)
    )

# Window frames on left and right sides (brighter)
window_positions = [40, 85, 130, 175]
frame_color = (60, 90, 110)
highlight_color = (100, 130, 140)

for wy in window_positions:
    # Left window frames
    draw.rectangle([15, wy, 25, wy + 18], outline=frame_color, width=2)
    draw.rectangle([17, wy + 2, 23, wy + 16], outline=highlight_color, width=1)

    # Right window frames
    draw.rectangle([760, wy, 770, wy + 18], outline=frame_color, width=2)
    draw.rectangle([762, wy + 2, 768, wy + 16], outline=highlight_color, width=1)

# Window glass reflections
for wy in window_positions:
    for offset in [0, 5]:
        pixels[19, wy + 3 + offset] = (120, 140, 150)
        pixels[766, wy + 3 + offset] = (120, 140, 150)

# Structural ribbing (vertical support lines - more visible)
rib_positions = [80, 200, 320, 440, 560, 680]
for rx in rib_positions:
    for ry in range(0, height - 30, 2):
        r, g, b = pixels[rx, ry]
        pixels[rx, ry] = (max(0, r + 5), max(0, g + 8), max(0, b + 15))

# Save as PNG
img.save('preview-oneill.png', 'PNG')
print("✓ Created preview-oneill.png")
