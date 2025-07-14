// src/email/template/welcome.template.ts
export const welcomeTemplate = (name: string, accountUrl: string) => `
  <!DOCTYPE html>
  <html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      body { 
        font-family: Arial, sans-serif; 
        background-color: #f3f4f6; 
        margin: 0; 
        padding: 0; 
        line-height: 1.6;
      }
      .container { 
        background-color: #fff; 
        max-width: 600px; 
        margin: 40px auto; 
        border-radius: 8px; 
        box-shadow: 0 4px 10px rgba(0,0,0,0.1); 
        overflow: hidden; 
      }
      .header { 
        background-color: #2563eb; 
        color: white; 
        text-align: center; 
        padding: 30px 20px; 
      }
      .header h1 {
        margin: 0;
        font-size: 24px;
      }
      .content { 
        padding: 30px 20px; 
        color: #374151; 
      }
      .content p {
        margin: 0 0 15px 0;
        font-size: 16px;
      }
      .button { 
        display: inline-block; 
        margin-top: 25px; 
        padding: 12px 20px; 
        background-color: #2563eb; 
        color: white; 
        text-decoration: none; 
        border-radius: 5px; 
        font-weight: bold;
        transition: background-color 0.3s;
      }
      .button:hover {
        background-color: #1d4ed8;
      }
      .footer { 
        text-align: center; 
        font-size: 13px; 
        color: #6b7280; 
        padding: 20px; 
        background-color: #f9fafb;
      }
      @media (max-width: 600px) {
        .container {
          margin: 20px;
          border-radius: 4px;
        }
        .header, .content {
          padding: 20px 15px;
        }
      }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h1>Bienvenue sur MonApp 🎉</h1>
      </div>
      <div class="content">
        <p>Bonjour <strong>${name}</strong>,</p>
        <p>Merci de vous être inscrit sur MonApp ! Nous sommes ravis de vous accueillir dans notre communauté.</p>
        <p>Vous pouvez dès maintenant accéder à votre compte et découvrir toutes les fonctionnalités disponibles.</p>
        <a href="${accountUrl}" class="button">Accéder à mon compte</a>
      </div>
      <div class="footer">
        <p>&copy; 2025 MonApp - Tous droits réservés</p>
        <p>Si vous avez des questions, n'hésitez pas à nous contacter.</p>
      </div>
    </div>
  </body>
  </html>
`;