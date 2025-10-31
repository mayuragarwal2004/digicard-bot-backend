import express from 'express';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// Get digital card by user ID
router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    
    const digiCard = await prisma.digiCard.findUnique({
      where: { userId },
      include: {
        user: {
          select: { phoneNumber: true, createdAt: true }
        }
      }
    });

    if (!digiCard) {
      return res.status(404).json({ error: 'Digital card not found' });
    }

    res.json(digiCard);
  } catch (error) {
    console.error('Error fetching digital card:', error);
    res.status(500).json({ error: 'Failed to fetch digital card' });
  }
});

// Update digital card
router.put('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const updateData = req.body;

    const digiCard = await prisma.digiCard.upsert({
      where: { userId },
      update: updateData,
      create: {
        userId,
        ...updateData
      }
    });

    res.json(digiCard);
  } catch (error) {
    console.error('Error updating digital card:', error);
    res.status(500).json({ error: 'Failed to update digital card' });
  }
});

// Get all digital cards (for admin/testing)
router.get('/', async (req, res) => {
  try {
    const digiCards = await prisma.digiCard.findMany({
      include: {
        user: {
          select: { phoneNumber: true, createdAt: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(digiCards);
  } catch (error) {
    console.error('Error fetching digital cards:', error);
    res.status(500).json({ error: 'Failed to fetch digital cards' });
  }
});

export default router;