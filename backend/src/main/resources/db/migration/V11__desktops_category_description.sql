-- V11: since V8 the Desktops category holds brand pre-builts (Dell, HP, Lenovo...); the FutureTech-made
-- builds live under "ForgeAI Models". The V2 description still promised FutureTech desktops.
UPDATE categories
SET description = 'Ready-to-use pre-built desktops from Dell, HP, Lenovo, ASUS, Apple and more.'
WHERE slug = 'desktops';
