# Connecting our model with fast api
import pandas as pd
import joblib
from pydantic import BaseModel
from fastapi import FastAPI
model=joblib.load('Mental_Health_Model.pkl')


# 1st Pydantic Model

class StudentData(BaseModel):
    Age                           :int
    Gender                        :str
    Country                       :str
    Academic_Level                :str
    Most_Used_Platform            :str
    Purpose_Of_Use                :str
    Avg_Daily_Usage_Hours         :float
    Daily_Unlocks                 :int
    Study_Hours                   :float
    Physical_Activity_Hours       :float
    Sleep_Hours_Per_Night         :float
    Stress_Level                  :str
    Mental_Health_Score           :float

app=FastAPI()

@app.get('/')
def greet():
    return ("Welcome")


@app.post('/predict')

def pred(data: StudentData):
    inputrow=pd.DataFrame(
        [
            {
                'Age':data.age,
                'Gender':data.Gender,
                'Academic_Level':data.Academic_Level,
                'Most_Used_Platform':data.Most_Used_Platform,
                'Purpose_Of_Use':data.Purpose_Of_Use,
                'Avg_Daily_Usage_Hours':data.Avg_Daily_Usage_Hours,
                'Daily_Unlocks':data.Daily_Unlocks,
                'Study_Hours':data.Study_Hours,
                'Physical_Activity_Hours':data.Physical_Activity_Hours,
                'Sleep_Hours_Per_Night':data.Sleep_Hours_Per_Night,
                'Stress_Level':data.Stress_Level,
                'country':data.Country,
                
            }
        ]
    )