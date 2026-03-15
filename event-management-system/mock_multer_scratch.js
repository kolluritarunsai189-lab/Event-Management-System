const express = require('express');
const multer = require('multer');
const request = require('supertest');

const app = express();
app.use(express.json());

const uploadPoster = multer();

app.post('/events', uploadPoster.fields([{ name: 'poster', maxCount: 1 }]), (req, res) => {
    console.log('Is req.body undefined?', req.body === undefined);
    try {
        const { title } = req.body;
        res.status(200).send('OK');
    } catch (err) {
        res.status(500).send(err.message);
    }
});

async function run() {
    // 1. JSON request
    const r1 = await request(app).post('/events').send({ title: 'test' }).set('Content-Type', 'application/json');
    console.log('JSON Request:', r1.text);

    // 2. Multipart request
    const r2 = await request(app).post('/events').field('title', 'test');
    console.log('Multipart Request:', r2.text);

    // 3. No content type
    const r3 = await request(app).post('/events').send('some text').set('Content-Type', 'text/plain');
    console.log('Plain Text Request:', r3.text);
}
run();
