import express from 'express'
import { getAllBuyers, getBuyerById, createBuyer, updateBuyer, deleteBuyer } from '../database/buyers.js'

const router = express.Router()

function handleError(res, err) {
  console.error(err)
  res.status(500).json({ error: 'Internal Server Error' })
}

function handleNotFound(res) {
  res.status(404).json({ error: 'Buyer not found' })
}

router.get('/', (req, res) => {
  getAllBuyers()
    .then(buyers => res.json(buyers))
    .catch(err => handleError(res, err))
})

router.get('/:id', (req, res) => {
  getBuyerById(req.params.id)
    .then(buyer => buyer ? res.json(buyer) : handleNotFound(res))
    .catch(err => handleError(res, err))
})

router.post('/', (req, res) => {
  createBuyer(req.body)
    .then(newBuyer => res.status(201).json(newBuyer))
    .catch(err => handleError(res, err))
})

router.patch('/:id', (req, res) => {
  updateBuyer(req.params.id, req.body)
    .then(updatedBuyer => updatedBuyer ? res.json(updatedBuyer) : handleNotFound(res))
    .catch(err => handleError(res, err))
})

router.delete('/:id', (req, res) => {
  deleteBuyer(req.params.id)
    .then(deletedBuyer => deletedBuyer ? res.json(deletedBuyer) : handleNotFound(res))
    .catch(err => handleError(res, err))
})

export default router
