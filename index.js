require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const jwt = require('jsonwebtoken');
const PORT = process.env.PORT || 5000;
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
app.use(express.json());
app.use(cors());

const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.pcjdk.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();
    // // Send a ping to confirm a successful connection
    // await client.db('admin').command({ ping: 1 });
    console.log('Pinged your deployment. You successfully connected to MongoDB!');
    const projectCollection = client.db('Portfolio').collection('Projects');
    const socialCollection = client.db('Portfolio').collection('SocialLinks');
    const expCollection = client.db('Portfolio').collection('Experiences');
    const eduCollection = client.db('Portfolio').collection('Educations');
    const reviewsCollections = client.db('Portfolio').collection('Comments');
    const userCollections = client.db('Portfolio').collection('Users');
    const skillCollection = client.db('Portfolio').collection('Skills');
    const expertiseCollection = client.db('Portfolio').collection('Expertise');
    // JWT Route
    app.post('/jwt', async (req, res) => {
      const userData = req.body;
      const token = jwt.sign(userData, process.env.ACCESS_TOKEN, { expiresIn: '1h' });
      res.send({ token });
    });
    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      const query = { email: email };
      const result = await userCollections.findOne(query);
      if (result?.role === 'admin') {
        return next();
      }
      return res.status(405).send({ message: 'Admin Not Verified' });
    };
    const verifyToken = (req, res, next) => {
      if (!req.headers.authorization) {
        return res.status(405).send({ message: 'Invalid Token' });
      } else {
        const token = req.headers.authorization.split(' ')[1];
        jwt.verify(token, process.env.ACCESS_TOKEN, function (err, decoded) {
          if (err) {
            return res.status(403).send({ message: 'token is not valid' });
          }
          req.decoded = decoded;
          next();
        });
      }
    };

    //admin find out
    app.get('/roleAdmin/:email', verifyToken, verifyAdmin, async (req, res) => {
      const email = req.params.email;
      if (!req.decoded?.email || email !== req.decoded.email) {
        return res.status(405).send({ message: 'Invalid Admin Token' });
      }
      const query = { email: email };
      const result = await userCollections.findOne(query);
      let isAdmin = false;
      if (result) {
        isAdmin = result.role === 'admin';
      }
      return res.send({ isAdmin });
    });

    const sanitizeProjectPayload = (payload = {}, isCreate = false) => {
      const allowedFields = [
        'title',
        'description',
        'category',
        'status',
        'link',
        'gitLink',
        'image',
        'mobileImage',
        'thumbImages',
        'features',
        'techs',
        'selection',
        'comments',
        'order',
      ];
      const data = {};
      for (const field of allowedFields) {
        if (payload[field] !== undefined) {
          data[field] = payload[field];
        }
      }

      if (Array.isArray(data.thumbImages) === false && data.thumbImages !== undefined) {
        data.thumbImages = [];
      }
      if (Array.isArray(data.features) === false && data.features !== undefined) {
        data.features = [];
      }
      if (Array.isArray(data.techs) === false && data.techs !== undefined) {
        data.techs = [];
      }
      if (data.order !== undefined) {
        data.order = Number(data.order);
        if (Number.isNaN(data.order)) {
          delete data.order;
        }
      }

      if (isCreate) {
        if (data.selection === undefined) data.selection = 'not_selected';
        if (data.status === undefined) data.status = 'DEVELOPED';
        if (data.comments === undefined) data.comments = 0;
        if (!Array.isArray(data.thumbImages)) data.thumbImages = [];
        if (!Array.isArray(data.features)) data.features = [];
        if (!Array.isArray(data.techs)) data.techs = [];
        if (data.order === undefined) data.order = 9999;
      }

      data.date = new Date().toLocaleDateString();
      return data;
    };

    const skillCategoryPriority = {
      frontend: 1,
      backend: 2,
      database: 3,
      tools: 4,
    };

    const sortByOrder = (items = []) =>
      items.sort((a, b) => {
        const orderA = Number.isFinite(Number(a.order)) ? Number(a.order) : Number.MAX_SAFE_INTEGER;
        const orderB = Number.isFinite(Number(b.order)) ? Number(b.order) : Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        return String(a._id).localeCompare(String(b._id));
      });

    //Getting Projects
    app.get('/projects', async (req, res) => {
      try {
        const result = await projectCollection.find().toArray();
        const sorted = sortByOrder(result);
        res.send(sorted);
      } catch (error) {
        res.send(error);
      }
    });

    // skills
    app.get('/skills', async (req, res) => {
      try {
        let skills = await skillCollection.find().toArray();
        const sorted = skills.sort((a, b) => {
          const categoryA = skillCategoryPriority[a.category] || Number.MAX_SAFE_INTEGER;
          const categoryB = skillCategoryPriority[b.category] || Number.MAX_SAFE_INTEGER;
          if (categoryA !== categoryB) return categoryA - categoryB;
          const orderA = Number.isFinite(Number(a.groupOrder)) ? Number(a.groupOrder) : Number.MAX_SAFE_INTEGER;
          const orderB = Number.isFinite(Number(b.groupOrder)) ? Number(b.groupOrder) : Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          return String(a._id).localeCompare(String(b._id));
        });
        res.send(sorted);
      } catch (error) {
        res.send(error);
      }
    });

    app.patch('/update-skill-group-order/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const { groupOrder, category } = req.body;
        const nextGroupOrder = Number(groupOrder);
        if (Number.isNaN(nextGroupOrder)) {
          return res.status(400).send({ message: 'Invalid groupOrder value' });
        }
        if (!skillCategoryPriority[category]) {
          return res.status(400).send({ message: 'Invalid category value' });
        }
        const query = { _id: new ObjectId(id) };
        const result = await skillCollection.updateOne(query, { $set: { category, groupOrder: nextGroupOrder } });
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    app.patch('/update-skill-order/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const { order } = req.body;
        const nextOrder = Number(order);
        if (Number.isNaN(nextOrder)) {
          return res.status(400).send({ message: 'Invalid order value' });
        }
        const query = { _id: new ObjectId(id) };
        const result = await skillCollection.updateOne(query, { $set: { groupOrder: nextOrder } });
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });
    //get each projects
    app.get('/project/:id', async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };
        const result = await projectCollection.findOne(query);
        res.send(result);
      } catch (err) {
        res.send(err);
      }
    });
    //add project
    app.post('/add-project', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const formData = sanitizeProjectPayload(req.body, true);
        const result = await projectCollection.insertOne(formData);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });
    //delete projects
    app.delete('/delete-project/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };
        const result = await projectCollection.deleteOne(query);
        res.send(result);
      } catch (Error) {
        res.send(Error);
      }
    });
    //update project
    app.patch('/update-project/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const data = sanitizeProjectPayload(req.body, false);
        const query = { _id: new ObjectId(id) };
        if (Object.keys(data).length === 0) {
          return res.status(400).send({ message: 'No valid fields to update' });
        }
        const updatedData = {
          $set: data,
        };
        const result = await projectCollection.updateOne(query, updatedData);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });
    //getting social links
    app.get('/social-links', async (req, res) => {
      try {
        const result = await socialCollection.find().toArray();
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });
    //educations fetched
    app.get('/educations', async (req, res) => {
      try {
        const result = await eduCollection.find().sort({ order: 1 }).toArray();
        res.send(result);
      } catch (err) {
        res.send(err);
      }
    });

    // Add new education
    app.post('/add-education', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const { period, title, location, order } = req.body;

        if (!period || !title || !location) {
          return res.status(400).send({ message: 'Period, title, and location are required' });
        }

        const newEducation = {
          period: period.trim(),
          title: title.trim(),
          location: location.trim(),
          order: Number.isFinite(Number(order)) ? Number(order) : 9999,
          date: new Date().toLocaleDateString(),
        };

        const result = await eduCollection.insertOne(newEducation);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Update education
    app.patch('/update-education/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const { period, title, location, order } = req.body;

        if (!period || !title || !location) {
          return res.status(400).send({ message: 'Period, title, and location are required' });
        }

        const updateData = {
          $set: {
            period: period.trim(),
            title: title.trim(),
            location: location.trim(),
            order: Number.isFinite(Number(order)) ? Number(order) : 9999,
          },
        };

        const query = { _id: new ObjectId(id) };
        const result = await eduCollection.updateOne(query, updateData);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Delete education
    app.delete('/delete-education/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };
        const result = await eduCollection.deleteOne(query);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    //experiences fetched
    app.get('/experiences', async (req, res) => {
      try {
        const result = await expCollection.find().sort({ order: 1 }).toArray();
        res.send(result);
      } catch (err) {
        res.send(err);
      }
    });

    // Add new experience
    app.post('/add-experience', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const { period, title, location, links, order } = req.body;

        if (!period || !title || !location) {
          return res.status(400).send({ message: 'Period, title, and location are required' });
        }

        const newExperience = {
          period: period.trim(),
          title: title.trim(),
          location: location.trim(),
          links: Array.isArray(links) ? links : [],
          order: Number.isFinite(Number(order)) ? Number(order) : 9999,
          date: new Date().toLocaleDateString(),
        };

        const result = await expCollection.insertOne(newExperience);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Update experience
    app.patch('/update-experience/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const { period, title, location, links, order } = req.body;

        if (!period || !title || !location) {
          return res.status(400).send({ message: 'Period, title, and location are required' });
        }

        const updateData = {
          $set: {
            period: period.trim(),
            title: title.trim(),
            location: location.trim(),
            links: Array.isArray(links) ? links : [],
            order: Number.isFinite(Number(order)) ? Number(order) : 9999,
          },
        };

        const query = { _id: new ObjectId(id) };
        const result = await expCollection.updateOne(query, updateData);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Delete experience
    app.delete('/delete-experience/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };
        const result = await expCollection.deleteOne(query);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });
    //reviews fetching
    app.get('/get-reviews', async (req, res) => {
      try {
        const result = await reviewsCollections.find().toArray();
        res.send(result);
      } catch (Error) {
        res.send(Error);
      }
    });
    //add-reviews
    app.post('/add-review', async (req, res) => {
      try {
        const data = req.body;
        const result = await reviewsCollections.insertOne(data);
        res.send(result);
      } catch (err) {
        res.send(err);
      }
    });
    //delete reviews
    app.delete('/delete-reviews/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };
        const result = await reviewsCollections.deleteOne(query);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // EXPERTISE MANAGEMENT ENDPOINTS
    // Get all expertise
    app.get('/expertise', async (req, res) => {
      try {
        const result = await expertiseCollection.find().sort({ order: 1 }).toArray();
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Add new expertise
    app.post('/add-expertise', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const { title, description, order } = req.body;

        if (!title || !description) {
          return res.status(400).send({ message: 'Title and description are required' });
        }

        const newExpertise = {
          title: title.trim(),
          description: description.trim(),
          order: Number.isFinite(Number(order)) ? Number(order) : 9999,
          date: new Date().toLocaleDateString(),
        };

        const result = await expertiseCollection.insertOne(newExpertise);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Update expertise
    app.patch('/update-expertise/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const { title, description, order } = req.body;

        if (!title || !description) {
          return res.status(400).send({ message: 'Title and description are required' });
        }

        const updateData = {
          $set: {
            title: title.trim(),
            description: description.trim(),
            order: Number.isFinite(Number(order)) ? Number(order) : 9999,
          },
        };

        const query = { _id: new ObjectId(id) };
        const result = await expertiseCollection.updateOne(query, updateData);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });

    // Delete expertise
    app.delete('/delete-expertise/:id', verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };
        const result = await expertiseCollection.deleteOne(query);
        res.send(result);
      } catch (error) {
        res.send(error);
      }
    });
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get('/', async (req, res) => {
  res.send('Projects are Cooking');
});
app.listen(PORT, () => {
  console.log(`Ports are running on ${PORT}`);
});
