import express from 'express'

import buyersRouter from './routes/buyers.js'

const app = express()
const port = 3000

app.use(express.json())
app.use('/buyers', buyersRouter)

app.get('/', (req, res) => {
  res.send('Hello World!')
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
}) 